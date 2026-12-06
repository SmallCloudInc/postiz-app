import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SourcePostsService } from './source-posts.service';

const redis = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock('@gitroom/nestjs-libraries/redis/redis.service', () => ({
  ioRedis: redis,
}));
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service',
  () => ({ IntegrationService: class {} })
);
vi.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({
  IntegrationManager: class {},
}));

const POST = { id: '42', text: 'hi', author: { name: 'Ada', handle: 'ada' }, media: [] };

const setup = () => {
  const sourcePost = vi.fn(async (): Promise<any> => POST);
  const service = new SourcePostsService(
    {
      getIntegrationById: async () => ({ providerIdentifier: 'x' }),
    } as any,
    { getSocialIntegration: () => ({ identifier: 'x', sourcePost }) } as any
  );
  return { sourcePost, get: () => service.getSourcePost('org', 'desk-x', '42') };
};

describe('SourcePostsService', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    redis.get.mockReset().mockImplementation(async (key) => data.get(key) ?? null);
    redis.set.mockReset().mockImplementation(async (key, value) => data.set(key, value));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reads a post once and keeps it for a day', async () => {
    const { get, sourcePost } = setup();
    expect(await get()).toEqual(POST);
    expect(await get()).toEqual(POST);
    expect(sourcePost).toHaveBeenCalledTimes(1);
    expect(redis.set).toHaveBeenCalledWith('sourcePost:x:42', JSON.stringify(POST), 'EX', 86400);
  });

  it('remembers a deleted post for an hour', async () => {
    const { get, sourcePost } = setup();
    sourcePost.mockResolvedValue(undefined);
    expect(await get()).toBeNull();
    expect(await get()).toBeNull();
    expect(sourcePost).toHaveBeenCalledTimes(1);
    expect(redis.set).toHaveBeenCalledWith('sourcePost:x:42', 'null', 'EX', 3600);
  });

  it('is null when the platform fails, and asks again next time', async () => {
    const { get, sourcePost } = setup();
    sourcePost.mockRejectedValueOnce(new Error('503'));
    expect(await get()).toBeNull();
    expect(redis.set).not.toHaveBeenCalled();
    expect(await get()).toEqual(POST);
  });

  it('stops waiting after 5 seconds and keeps a late answer', async () => {
    vi.useFakeTimers();
    const { get, sourcePost } = setup();
    let answer: (post: object) => void = () => undefined;
    sourcePost.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const slow = get();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await slow).toBeNull();
    answer(POST);
    await vi.advanceTimersByTimeAsync(0);
    expect(await get()).toEqual(POST);
    expect(sourcePost).toHaveBeenCalledTimes(1);
  });

  it('is null on a platform that has no such read', async () => {
    const service = new SourcePostsService(
      { getIntegrationById: async () => null } as any,
      { getSocialIntegration: () => undefined } as any
    );
    expect(await service.getSourcePost('org', 'gone', '42')).toBeNull();
  });
});
