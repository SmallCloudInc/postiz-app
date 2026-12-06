import { createServer, IncomingHttpHeaders, Server } from 'http';
import { AddressInfo } from 'net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Webhook } from 'standardwebhooks';
import { PostsService } from './posts.service';

// every collaborator is a stub; the modules that load Prisma, the providers
// or Redis are replaced
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/posts/posts.repository',
  () => ({ PostsRepository: class {} })
);
vi.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({
  IntegrationManager: class {},
}));
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service',
  () => ({ IntegrationService: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/media/media.service',
  () => ({ MediaService: class {} })
);
vi.mock('@gitroom/nestjs-libraries/short-linking/short.link.service', () => ({
  ShortLinkService: class {},
}));
vi.mock('@gitroom/nestjs-libraries/openai/openai.service', () => ({
  OpenaiService: class {},
}));
vi.mock('@gitroom/nestjs-libraries/upload/upload.factory', () => ({
  UploadFactory: { createStorage: () => ({}) },
}));
vi.mock('@gitroom/nestjs-libraries/redis/redis.service', () => ({
  ioRedis: {},
}));
vi.mock(
  '@gitroom/nestjs-libraries/integrations/refresh.integration.service',
  () => ({ RefreshIntegrationService: class {} })
);

const HOUR = 3600000;
const WHSEC = `whsec_${Buffer.from('spec-only-key-not-a-secret').toString(
  'base64'
)}`;
const RAW = 'spec-only raw key, not base64!';
const TOKEN = 'spec-only-token';

// the mock receiver, on 127.0.0.1
let server: Server;
let answer: (window: string) => number;
let received: { headers: IncomingHttpHeaders; raw: string; window: string }[];

const setup = (ageHours: number, statsUpdatedAt: Date | null = null) => {
  const post = {
    id: 'p1',
    state: 'PUBLISHED' as const,
    releaseId: '199',
    releaseURL: 'https://twitter.com/spec/status/199',
    publishDate: new Date(Date.now() - ageHours * HOUR),
    review: { id: 'r1', statsUpdatedAt },
  };
  const repository = {
    getReviewStatsPost: vi.fn(async (id: string, orgId?: string) =>
      id === post.id && (!orgId || orgId === 'org') ? post : null
    ),
  };
  const none = {} as never;
  const service = new PostsService(
    repository as never,
    none,
    none,
    none,
    none,
    none,
    none,
    none
  );
  return { service, post, publishedAt: post.publishDate.toISOString() };
};
const windows = () => received.map((r) => r.window);

let lines: string[];
beforeEach(async () => {
  received = [];
  lines = [];
  answer = () => 200;
  for (const method of ['log', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => {
      lines.push(args.join(' '));
    });
  }
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const { window } = JSON.parse(raw);
      received.push({ headers: req.headers, raw, window });
      res.writeHead(answer(window)).end();
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  vi.stubEnv('SOCIAL_STATS_WEBHOOK_URL', `http://127.0.0.1:${port}/routine`);
  vi.stubEnv('SOCIAL_STATS_WEBHOOK_SECRET', WHSEC);
  vi.stubEnv('SOCIAL_STATS_WEBHOOK_TOKEN', '');
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the review stats wake request', () => {
  it.each([
    ['whsec_', WHSEC, new Webhook(WHSEC)],
    ['raw', RAW, new Webhook(Buffer.from(RAW, 'utf8'), { format: 'raw' })],
  ])('has a valid signature with a %s key', async (_, secret, verifier) => {
    vi.stubEnv('SOCIAL_STATS_WEBHOOK_SECRET', secret);
    vi.stubEnv('SOCIAL_STATS_WEBHOOK_TOKEN', TOKEN);
    const { service, publishedAt } = setup(1);
    await service.sendReviewStats('p1', '1h', publishedAt);
    const [{ raw, headers }] = received;
    expect(
      verifier.verify(raw, headers as Record<string, string>)
    ).toMatchObject({ eventId: 'review-stats:p1:1h', tweetId: '199' });
    expect(() =>
      verifier.verify(`${raw} `, headers as Record<string, string>)
    ).toThrow();
  });

  it('sends the bearer token when it is set, from the wake and the manual route', async () => {
    vi.stubEnv('SOCIAL_STATS_WEBHOOK_TOKEN', TOKEN);
    const { service, publishedAt } = setup(1);
    await service.sendReviewStats('p1', '1h', publishedAt);
    await service.wakeReviewStats('org', 'p1', '1h');
    expect(received.map((r) => r.headers.authorization)).toEqual([
      `Bearer ${TOKEN}`,
      `Bearer ${TOKEN}`,
    ]);
  });

  it.each([undefined, ''])(
    'sends no Authorization header when the token is %j',
    async (token) => {
      vi.stubEnv('SOCIAL_STATS_WEBHOOK_TOKEN', token);
      const { service, publishedAt } = setup(1);
      await service.sendReviewStats('p1', '1h', publishedAt);
      await service.wakeReviewStats('org', 'p1', '1h');
      expect(received).toHaveLength(2);
      for (const { headers } of received) {
        expect(headers).not.toHaveProperty('authorization');
        expect(headers['webhook-signature']).toMatch(/^v1,/);
      }
    }
  );
});

describe('catch-up', () => {
  it('sends the earlier windows with no snapshot first, once each', async () => {
    const { service, publishedAt } = setup(7 * 24);
    await service.sendReviewStats('p1', '7d', publishedAt, 1, 6);
    expect(windows()).toEqual(['1h', '24h', '7d']);
  });

  it('leaves out a window answered by a snapshot', async () => {
    const { service, publishedAt } = setup(
      24,
      new Date(Date.now() - 22 * HOUR)
    );
    await service.sendReviewStats('p1', '24h', publishedAt, 1, 6);
    expect(windows()).toEqual(['24h']);
  });

  it('is not repeated by a retry, and its failure does not stop the window', async () => {
    const { service, publishedAt } = setup(24);
    answer = (window) => (window === '1h' ? 401 : 200);
    await service.sendReviewStats('p1', '24h', publishedAt, 1, 6);
    await service.sendReviewStats('p1', '24h', publishedAt, 2, 6);
    expect(windows()).toEqual(['1h', '24h', '24h']);
    expect(lines).toContain(
      'Review stats wake FAILED post=p1 window=1h status=401 eventId=review-stats:p1:1h source=catch-up'
    );
  });
});

describe('failures', () => {
  it('throws on every 401 and logs FAILED on the last attempt only', async () => {
    const { service, publishedAt } = setup(1);
    answer = () => 401;
    const failed =
      'Review stats wake FAILED post=p1 window=1h status=401 eventId=review-stats:p1:1h source=wake';
    await expect(
      service.sendReviewStats('p1', '1h', publishedAt, 5, 6)
    ).rejects.toThrow('401');
    expect(lines).not.toContain(failed);
    await expect(
      service.sendReviewStats('p1', '1h', publishedAt, 6, 6)
    ).rejects.toThrow('401');
    expect(lines).toContain(failed);
  });

  // fetch quotes a bad URL and a bad header value in its error message
  it.each([
    ['SOCIAL_STATS_WEBHOOK_URL', 'not-a-url-private'],
    ['SOCIAL_STATS_WEBHOOK_TOKEN', 'private\ntoken'],
  ])('never shows a malformed %s', async (name, value) => {
    vi.stubEnv(name, value);
    const { service, publishedAt } = setup(1);
    const error = await service
      .sendReviewStats('p1', '1h', publishedAt)
      .catch((err) => String(err));
    const manual = await service.wakeReviewStats('org', 'p1', '1h');
    expect(manual).toMatchObject({ delivered: false, status: null });
    expect(`${error} ${JSON.stringify(manual)} ${lines}`).not.toContain(
      'private'
    );
  });
});

describe('the manual wake', () => {
  it('returns the receiver status', async () => {
    const { service } = setup(2);
    answer = () => 401;
    expect(await service.wakeReviewStats('org', 'p1', '1h')).toMatchObject({
      delivered: false,
      status: 401,
    });
    answer = () => 202;
    expect(await service.wakeReviewStats('org', 'p1', '1h')).toMatchObject({
      delivered: true,
      status: 202,
    });
    expect(windows()).toEqual(['1h', '1h']);
  });

  it('refuses another organization and an unpublished post', async () => {
    const { service, post } = setup(2);
    await expect(
      service.wakeReviewStats('other', 'p1', '1h')
    ).rejects.toMatchObject({ status: 404 });
    Object.assign(post, { state: 'QUEUE' });
    await expect(
      service.wakeReviewStats('org', 'p1', '1h')
    ).rejects.toMatchObject({ status: 422 });
    expect(received).toEqual([]);
  });
});

describe('reviewStatsDue', () => {
  const overdue = (ageHours: number, statsUpdatedAt: Date | null = null) => {
    const { service, post } = setup(ageHours);
    return service
      .reviewStatsDue(post, statsUpdatedAt)!
      .filter((w) => w.overdue)
      .map((w) => w.window);
  };

  it('is overdue 30 minutes after a window with no snapshot', () => {
    expect(overdue(1.4)).toEqual([]);
    expect(overdue(1.6)).toEqual(['1h']);
    expect(overdue(25)).toEqual(['1h', '24h']);
  });

  it('clears with a snapshot captured since it was due, however late', () => {
    expect(overdue(5, new Date(Date.now() - 4.5 * HOUR))).toEqual(['1h']);
    expect(overdue(5, new Date())).toEqual([]);
  });

  it('is null for a post with no real release', () => {
    const { service, post } = setup(5);
    expect(
      service.reviewStatsDue({ ...post, state: 'QUEUE' }, null)
    ).toBeNull();
    expect(
      service.reviewStatsDue({ ...post, releaseId: 'missing' }, null)
    ).toBeNull();
  });
});
