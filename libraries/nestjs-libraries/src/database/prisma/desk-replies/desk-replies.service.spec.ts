import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DeskRepliesService } from './desk-replies.service';
import { ComposeSlotsService } from '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.service';
import { GrowthDeskService } from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service';
import { ReviewsService } from '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.service';

// the services run for real on stubbed repositories; modules that would load
// Temporal, Prisma or the providers are replaced
vi.mock('@gitroom/nestjs-libraries/database/prisma/prisma.service', () => ({
  PrismaRepository: class {},
  PrismaTransaction: class {},
}));
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/posts/posts.service',
  () => ({ PostsService: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/compose/compose.service',
  () => ({ QUEUE_LOCK_MINUTES: 2 })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service',
  () => ({ IntegrationService: class {} })
);
vi.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({
  IntegrationManager: class {},
}));

// Thu Dec 10 2026, 9:00 AM ET; the next slot is 10:30 (15:30 UTC)
const NOW = new Date('2026-12-10T14:00:00.000Z');
const SLOT = '2026-12-10T15:30:00.000Z';
const TEXT = 'a < b & c\n\nsee https://example.com';
const HTML = '<p>a &lt; b &amp; c</p><p></p><p>see https://example.com</p>';

const setup = () => {
  let version = 0;
  const row = {
    id: 'item',
    integrationId: 'desk-x',
    kind: 'reply',
    boardDate: '2026-12-10',
    sourcePostId: '42',
    status: 'new',
    payload: JSON.stringify({
      threadUrl: 'https://x.com/ada/status/42',
      targetPostId: '42',
      authorHandle: 'ada',
      ageMinutes: 60,
      whyFits: 'why',
      pointer: 'angle',
    }),
    usedPostId: null as string | null,
    createdAt: NOW,
    updatedAt: new Date(0),
  };
  const deskRepository = {
    getIntegration: async () => ({ id: 'desk-x' }),
    getPost: async () => ({
      id: 'reply-1',
      state: postState,
      settings: JSON.stringify({ __review_reply: true }),
    }),
    getResearchPage: async (
      _org: string,
      _integration: string,
      filter: { kind?: string; status?: string }
    ) =>
      filter.kind === row.kind &&
      (!filter.status || filter.status === row.status)
        ? [{ ...row }]
        : [],
    getResearchItem: async () => ({ ...row }),
    updateResearchItem: async (
      _org: string,
      _id: string,
      read: { status: string; updatedAt: Date },
      data: object
    ) => {
      if (
        row.status !== read.status ||
        row.updatedAt.getTime() !== read.updatedAt.getTime()
      ) {
        return 0;
      }
      Object.assign(row, data, { updatedAt: new Date(Date.now() + ++version) });
      return 1;
    },
  };
  let card: any = null;
  let postState = 'QUEUE';
  const reviewsRepository = {
    countSentRepliesTo: vi.fn(async () => 0),
    upsertPlanned: vi.fn(async (_o: string, _p: string, data: object) => {
      card = { ...data, status: 'planned', approvedText: null, flags: null };
      return card;
    }),
    getReplyToSend: vi.fn(async () => ({
      ...card,
      post: {
        state: 'DRAFT',
        group: 'group',
        integrationId: 'desk-x',
        parentPostId: null,
        childrenPost: [],
        integration: { providerIdentifier: 'x' },
      },
    })),
    sendReply: vi.fn(async () => undefined),
    removePlanned: vi.fn(async () => undefined),
    cancelReply: vi.fn(async () => undefined),
    getReplies: vi.fn(async () => [
      {
        ...card,
        postId: 'reply-1',
        post: {
          state: postState,
          publishDate: NOW,
          releaseId: null,
          releaseURL: null,
        },
      },
    ]),
  };
  const posts = {
    prepareReply: vi.fn(async () => ({
      in_reply_to_tweet_id: '42',
      __review_reply: true,
    })),
    validatePosts: vi.fn(async () => [
      { emptyContent: false, tooLong: false, maximumCharacters: 280 },
    ]),
    mapTypeToPost: vi.fn(async (body: any) => body),
    createPost: vi.fn(async (..._args: any[]) => [{ postId: 'reply-1' }]),
    startWorkflow: vi.fn(async () => undefined),
  };
  const getSourcePost = vi.fn(async () => ({ id: '42' }));
  const service = new DeskRepliesService(
    new GrowthDeskService(deskRepository as any),
    new ReviewsService(reviewsRepository as any, posts as any),
    new ComposeSlotsService({} as any),
    { getIntegrationById: async () => ({ providerIdentifier: 'x' }) } as any,
    {
      getSocialIntegration: () => ({
        name: 'X',
        quoteSettings: (url: string) => {
          const id = /x\.com\/\w+\/status\/(\d+)/.exec(url)?.[1];
          return id ? { quote_tweet_id: id } : undefined;
        },
      }),
    } as any,
    { getSourcePost } as any
  );
  const growthDesk = new GrowthDeskService(deskRepository as any);
  // a post idea from Research, with an X post as its source (SMA-103)
  const idea = (sourceUrl = 'https://x.com/ada/status/42') =>
    Object.assign(row, {
      kind: 'post',
      payload: JSON.stringify({
        topic: 'topic',
        sourceUrl,
        sourcePostId: '42',
        authorHandle: 'ada',
        whyFits: 'why',
      }),
    });
  const setPostState = (state: string) => (postState = state);
  return {
    service,
    getSourcePost,
    row,
    reviewsRepository,
    posts,
    card: () => card,
    setPostState,
    growthDesk,
    idea,
  };
};

describe('DeskRepliesService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    process.env.GROWTH_DESK_INTEGRATION_ID = 'desk-x';
  });
  afterEach(() => {
    vi.useRealTimers();
    delete process.env.GROWTH_DESK_INTEGRATION_ID;
  });

  it('writes nothing on a dry run and looks the thread up once', async () => {
    const { service, row, reviewsRepository, posts } = setup();
    const check = await service.send('org', 'item', {
      text: TEXT,
      mode: 'now',
      dryRun: true,
    });
    expect(check).toMatchObject({
      text: TEXT,
      slot: null,
      alreadyReplied: false,
    });
    expect(posts.prepareReply).toHaveBeenCalledTimes(1);
    expect(posts.createPost).not.toHaveBeenCalled();
    expect(reviewsRepository.upsertPlanned).not.toHaveBeenCalled();
    expect(row.status).toBe('new');
  });

  it('sends his text as a reply, links and markup kept', async () => {
    const { service, row, reviewsRepository, posts, card } = setup();
    await service.send('org', 'item', { text: TEXT, mode: 'now' });

    expect(posts.createPost).toHaveBeenCalledTimes(1);
    const [, body, , , keepLinks] = posts.createPost.mock.calls[0];
    expect(body.type).toBe('draft');
    expect(body.posts[0].value[0].content).toBe(HTML);
    expect(keepLinks).toBe(true);
    expect(posts.prepareReply).toHaveBeenCalledTimes(1);
    expect(reviewsRepository.sendReply).toHaveBeenCalledWith(
      'org',
      'reply-1',
      {
        settings: { in_reply_to_tweet_id: '42', __review_reply: true },
        publishDate: undefined,
      },
      expect.any(Array)
    );
    expect(card().originalText).toBe(TEXT);
    expect(JSON.parse(card().card)).toMatchObject({
      kind: 'reply',
      plannedText: TEXT,
      targetPostId: '42',
    });
    expect(row).toMatchObject({ status: 'used', usedPostId: 'reply-1' });
  });

  it('sends once on a double click', async () => {
    const { service, reviewsRepository, posts } = setup();
    const results = await Promise.allSettled([
      service.send('org', 'item', { text: TEXT, mode: 'now' }),
      service.send('org', 'item', { text: TEXT, mode: 'now' }),
    ]);
    const refused = results.filter((r) => r.status === 'rejected');
    expect(refused).toHaveLength(1);
    expect((refused[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictException
    );
    expect(reviewsRepository.sendReply).toHaveBeenCalledTimes(1);
    expect(posts.startWorkflow).toHaveBeenCalledTimes(1);
  });

  it('gives the thread back when the post it answers is gone', async () => {
    const { service, row, reviewsRepository, posts } = setup();
    posts.prepareReply.mockRejectedValue(new UnprocessableEntityException());
    await expect(
      service.send('org', 'item', { text: TEXT, mode: 'now' })
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(reviewsRepository.sendReply).not.toHaveBeenCalled();
    expect(reviewsRepository.removePlanned).toHaveBeenCalledTimes(1);
    expect(row).toMatchObject({ status: 'new', usedPostId: null });
  });

  it('keeps the thread used when the reply may have been queued', async () => {
    const { service, row, reviewsRepository } = setup();
    reviewsRepository.sendReply.mockRejectedValue(new Error('connection lost'));
    reviewsRepository.removePlanned.mockRejectedValue(new Error('not planned'));
    await expect(
      service.send('org', 'item', { text: TEXT, mode: 'now' })
    ).rejects.toThrow('connection lost');
    expect(row).toMatchObject({ status: 'used', usedPostId: 'reply-1' });
  });

  it('schedules at the next slot with jitter, as a reply', async () => {
    const { service, reviewsRepository, card } = setup();
    const check = await service.send('org', 'item', {
      text: TEXT,
      mode: 'later',
      dryRun: true,
    });
    expect(check.slot).toEqual(new Date(SLOT));
    expect(check).toMatchObject({ oldThreadHours: null });

    await service.send('org', 'item', {
      text: TEXT,
      mode: 'later',
      slot: SLOT,
    });
    const [, , data] = reviewsRepository.sendReply.mock.calls[0] as any[];
    const jitter = (data.publishDate.getTime() - +new Date(SLOT)) / 1000;
    expect(jitter).toBeGreaterThanOrEqual(180);
    expect(jitter).toBeLessThanOrEqual(1079);
    expect(data.settings.in_reply_to_tweet_id).toBe('42');
    // the card is on its ET day, at midnight
    expect(card().plannedSlot).toEqual(new Date('2026-12-10T05:00:00.000Z'));
  });

  it('warns when the thread is over 6 hours old by the slot', async () => {
    const { service, row } = setup();
    row.createdAt = new Date('2026-12-10T09:00:00.000Z'); // posted at 08:00
    const check = await service.send('org', 'item', {
      text: TEXT,
      mode: 'later',
      dryRun: true,
    });
    expect(check).toMatchObject({ oldThreadHours: 7 });
  });

  it('refuses Later without the slot he confirmed', async () => {
    const { service, row } = setup();
    for (const slot of [undefined, '2026-12-10T13:30:00.000Z']) {
      await expect(
        service.send('org', 'item', { text: TEXT, mode: 'later', slot })
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    }
    expect(row.status).toBe('new');
  });

  it('never reopens or dismisses a thread being answered', async () => {
    const { service, row, posts, setPostState } = setup();
    let reopened: Promise<unknown> | undefined;
    // a second tab reopens it while the first send looks the thread up
    posts.prepareReply.mockImplementation(async () => {
      setPostState('DRAFT');
      reopened = service.decide('org', 'item', { status: 'new' });
      await expect(reopened).rejects.toBeInstanceOf(ConflictException);
      setPostState('QUEUE');
      return { in_reply_to_tweet_id: '42', __review_reply: true };
    });
    await service.send('org', 'item', { text: TEXT, mode: 'now' });
    expect(reopened).toBeDefined();

    vi.setSystemTime(new Date(NOW.getTime() + 60 * 60000));
    for (const status of ['new', 'dismissed'] as const) {
      await expect(
        service.decide('org', 'item', { status })
      ).rejects.toBeInstanceOf(ConflictException);
    }
    expect(row).toMatchObject({ status: 'used', usedPostId: 'reply-1' });

    // a failed one can be tried again
    setPostState('ERROR');
    await service.decide('org', 'item', { status: 'new' });
    expect(row).toMatchObject({ status: 'new', usedPostId: null });
  });

  it('cancels a scheduled reply and gives his text back', async () => {
    const { service, row, reviewsRepository, posts } = setup();
    await service.send('org', 'item', {
      text: TEXT,
      mode: 'later',
      slot: SLOT,
    });
    expect(await service.cancel('org', 'item')).toEqual({
      id: 'item',
      text: TEXT,
    });
    expect(reviewsRepository.cancelReply).toHaveBeenCalledWith(
      'org',
      'reply-1',
      new Date('2026-12-10T14:02:00.000Z')
    );
    expect(posts.startWorkflow).toHaveBeenLastCalledWith(
      'x',
      'reply-1',
      'org',
      'DRAFT'
    );
    expect(row).toMatchObject({ status: 'new', usedPostId: null });
  });

  it('answers the source post of an idea and lists it on Replies', async () => {
    const { service, row, reviewsRepository, card, idea } = setup();
    idea();
    expect((await service.getReplies('org', {})).items).toEqual([]);
    await service.send('org', 'item', {
      text: TEXT,
      mode: 'later',
      slot: SLOT,
    });
    expect(JSON.parse(card().card)).toMatchObject({
      kind: 'reply',
      targetPostId: '42',
      targetUrl: 'https://x.com/ada/status/42',
    });
    expect(row).toMatchObject({ status: 'used', usedPostId: 'reply-1' });
    expect((await service.getReplies('org', {})).items).toMatchObject([
      {
        kind: 'post',
        threadUrl: 'https://x.com/ada/status/42',
        pointer: 'topic',
        reply: { postId: 'reply-1', text: TEXT },
      },
    ]);

    expect(await service.cancel('org', 'item')).toMatchObject({ text: TEXT });
    expect(reviewsRepository.cancelReply).toHaveBeenCalledTimes(1);
    expect(row).toMatchObject({ status: 'new', usedPostId: null });
  });

  it('refuses an idea whose link is not the X post its id names', async () => {
    const { service, row, posts, idea } = setup();
    for (const url of ['https://blog.dev/42', 'https://x.com/ada/status/43']) {
      idea(url);
      for (const dryRun of [true, false]) {
        await expect(
          service.send('org', 'item', { text: TEXT, mode: 'now', dryRun })
        ).rejects.toBeInstanceOf(UnprocessableEntityException);
      }
    }
    expect(posts.prepareReply).not.toHaveBeenCalled();
    expect(row.status).toBe('new');
  });

  it('leaves an idea that became a post of its own off Replies', async () => {
    const { service, row, reviewsRepository, idea } = setup();
    Object.assign(idea(), { status: 'used', usedPostId: 'post-1' });
    reviewsRepository.getReplies.mockResolvedValue([]);
    expect((await service.getReplies('org', {})).items).toEqual([]);
    await expect(
      service.decide('org', 'item', { status: 'new' })
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(row).toMatchObject({ status: 'used', usedPostId: 'post-1' });
  });

  it('keeps an answered idea from a Research or Write tab opened before', async () => {
    const { service, row, growthDesk, setPostState, idea } = setup();
    idea();
    await service.send('org', 'item', { text: TEXT, mode: 'now' });
    for (const body of [
      { status: 'dismissed' },
      { status: 'used', usedPostId: 'post-1' },
    ]) {
      await expect(
        growthDesk.updateResearch('org', 'item', body, 'session')
      ).rejects.toBeInstanceOf(ConflictException);
    }
    expect(row).toMatchObject({ status: 'used', usedPostId: 'reply-1' });

    setPostState('ERROR');
    await growthDesk.updateResearch(
      'org',
      'item',
      { status: 'new' },
      'session'
    );
    expect(row.status).toBe('new');
  });

  it('shows the post of a thread or an idea, never one its link is not for', async () => {
    const { service, idea, getSourcePost } = setup();
    expect(await service.getPost('org', 'item')).toEqual({ post: { id: '42' } });
    expect(getSourcePost).toHaveBeenCalledWith('org', 'desk-x', '42');
    idea();
    expect(await service.getPost('org', 'item')).toEqual({ post: { id: '42' } });
    idea('https://example.com/42');
    await expect(service.getPost('org', 'item')).rejects.toThrow(
      UnprocessableEntityException
    );
    expect(getSourcePost).toHaveBeenCalledTimes(2);
  });
});
