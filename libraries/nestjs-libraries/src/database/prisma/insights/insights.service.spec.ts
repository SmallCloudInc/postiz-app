import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InsightsService } from './insights.service';

// every collaborator is a stub; their modules are replaced so the spec
// doesn't load Temporal, Prisma or the providers
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/insights/insights.repository',
  () => ({ InsightsRepository: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.service',
  () => ({
    ReviewsService: class {},
    ENGAGEMENT_METRICS: ['likes', 'replies', 'reposts', 'quotes', 'bookmarks'],
  })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service',
  () => ({ GrowthDeskService: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.repository',
  () => ({ ComposeSlotsRepository: class {} })
);

// Thu Dec 10 2026, 9:00 AM ET
const NOW = new Date('2026-12-10T14:00:00.000Z');

const card = (
  postId: string,
  // the planned time, in UTC
  at: string,
  latestStats: Record<string, number> | null,
  extra: Record<string, unknown> = {}
) => ({
  postId,
  kind: 'post',
  integrationId: 'desk-x',
  publishStatus: 'published',
  // the specs plan in the ET daytime, so the UTC day is the board day
  boardDate: at.slice(0, 10),
  plannedSlot: new Date(at),
  publishDate: new Date(at),
  finalText: postId,
  releaseURL: null,
  latestStats,
  statsUpdatedAt: latestStats ? NOW : null,
  statsWindows: { '1h': null, '24h': null, '7d': null },
  ...extra,
});

const setup = (
  cards: ReturnType<typeof card>[],
  dates: string[] = [],
  snapshots: unknown[] = []
) => {
  // two cards a page, as a cursor of the next index
  const getReviewsRange = vi.fn(
    async (_org: string, q: { from: string; to: string; cursor?: string }) => {
      const all = cards.filter(
        (c) => c.boardDate >= q.from && c.boardDate <= q.to
      );
      const at = Number(q.cursor || 0);
      const page = all.slice(at, at + 2);
      return {
        posts: page.filter((c) => c.kind === 'post'),
        replies: page.filter((c) => c.kind === 'reply'),
        nextCursor: all.length > at + 2 ? String(at + 2) : null,
      };
    }
  );
  const service = new InsightsService(
    {
      getPublishDates: async () =>
        dates.map((d) => ({ publishDate: new Date(d) })),
      getGroups: async (_org: string, ids: string[]) =>
        ids.map((id) => ({ id, group: `g-${id}` })),
      countThreads: async () => [{ group: 'g-a', _count: { _all: 3 } }],
    } as any,
    { getReviewsRange } as any,
    {
      deskChannel: async () => 'desk-x',
      getVerifiedSnapshots: async () => snapshots,
    } as any
  );
  return { service, getReviewsRange };
};

const WEEK = { from: '2026-12-04', to: '2026-12-10' };

describe('InsightsService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('adds up every page of the desk channel’s published cards', async () => {
    const { service } = setup([
      card('old', '2026-12-01T17:30:00Z', { impressions: 100, likes: 1 }),
      card('a', '2026-12-07T17:30:00Z', { impressions: 400, likes: 10, quotes: 2 }),
      card('b', '2026-12-08T17:30:00Z', { impressions: 200, likes: 4 }),
      card('r', '2026-12-08T18:00:00Z', { impressions: 50 }, { kind: 'reply', authorHandle: 'paper' }),
      card('other', '2026-12-08T17:30:00Z', { impressions: 9000 }, { integrationId: 'else' }),
      card('draft', '2026-12-09T17:30:00Z', null, { publishStatus: 'planned' }),
    ]);
    const res = await service.getInsights('org', WEEK);
    expect(res.posts.map((p) => p.postId)).toEqual(['a', 'b', 'r']);
    expect(res.totals).toMatchObject({ published: 3, impressions: 650, engagements: 16 });
    expect(res.previousFrom).toBe('2026-11-27');
    expect(res.previousTotals).toMatchObject({ published: 1, impressions: 100 });
    expect(res.originals).toMatchObject({ published: 2, impressions: 600 });
    expect(res.replies).toMatchObject({ published: 1, impressions: 50, median: 50 });
    // the median reads 30 days, not only the range: 100, 200, 400
    expect(res.originals.median).toBe(200);
    expect(res.posts[0]).toMatchObject({ medianMultiple: 2, threadSize: 3, engagementRate: 0.03 });
    expect(res.posts[2].replyingTo).toBe('paper');
  });

  it('keeps missing stats null, not zero', async () => {
    const { service } = setup([card('a', '2026-12-07T17:30:00Z', null)]);
    const res = await service.getInsights('org', WEEK);
    expect(res.totals).toEqual({
      published: 1,
      withStats: 0,
      impressions: null,
      engagements: null,
      profileClicks: null,
    });
    expect(res.bestHour).toBeNull();
    expect(res.originals.median).toBeNull();
    expect(res.followers).toBeNull();
    expect(res.verified).toEqual({ goal: 500000, impressions: null, asOf: null });
  });

  it('puts a post in its day’s nearest slot and finds the best hour', async () => {
    const { service } = setup([
      // Mon 12:30 PM ET, a slot
      card('a', '2026-12-07T17:30:00Z', { impressions: 100, likes: 5 }),
      // Mon 1:10 PM ET, nearest to 12:30
      card('b', '2026-12-07T18:10:00Z', { impressions: 300, likes: 9 }),
      // Sat 12:30 PM ET: weekends have 1 PM instead
      card('c', '2026-12-05T17:30:00Z', { impressions: 80, likes: 1 }),
    ]);
    const res = await service.getInsights('org', WEEK);
    const filled = res.slots.filter((slot) => slot.posts);
    expect(filled).toEqual([
      { weekday: 1, time: '12:30', posts: 2, impressions: 200 },
      { weekday: 6, time: '13:00', posts: 1, impressions: 80 },
    ]);
    expect(res.bestHour).toMatchObject({ hour: 13, posts: 1, engagements: 9 });
  });

  it('counts the streak in ET days, kept until a whole day is missed', async () => {
    const dates = [
      '2026-12-01T15:00:00Z',
      '2026-12-02T15:00:00Z',
      '2026-12-03T15:00:00Z',
      // Tue Dec 8 and Wed Dec 9, 9 PM ET
      '2026-12-09T02:00:00Z',
      '2026-12-10T02:00:00Z',
    ];
    expect((await setup([], dates).service.getInsights('org', WEEK)).streak).toEqual({ current: 2, longest: 3 });
    expect((await setup([], dates.slice(0, 4)).service.getInsights('org', WEEK)).streak).toEqual({ current: 0, longest: 3 });
  });

  it('shows the newest snapshot of each verified figure', async () => {
    const { service } = setup([], [], [
      { verifiedImpressions: 40000, verifiedFollowers: 300, verifiedAsOf: new Date('2026-12-01T15:00:00Z') },
      { verifiedImpressions: 55000, verifiedFollowers: null, verifiedAsOf: new Date('2026-12-08T15:00:00Z') },
      { verifiedImpressions: null, verifiedFollowers: 330, verifiedAsOf: new Date('2026-12-09T15:00:00Z') },
    ]);
    const res = await service.getInsights('org', WEEK);
    expect(res.verified).toMatchObject({ impressions: 55000, asOf: new Date('2026-12-08T15:00:00Z') });
    expect(res.followers).toMatchObject({ value: 330, asOf: '2026-12-09', previous: 300 });
    // no snapshot in the range: nothing to compare
    const before = await service.getInsights('org', { from: '2026-12-03', to: '2026-12-06' });
    expect(before.followers).toMatchObject({ value: 300, previous: null });
  });

  it('never reads more than 62 days at once', async () => {
    const { service, getReviewsRange } = setup([]);
    await service.getInsights('org', { from: '2026-10-10', to: '2026-12-10' });
    expect(getReviewsRange.mock.calls.map(([, q]) => [q.from, q.to])).toEqual([
      ['2026-10-10', '2026-12-10'],
      ['2026-08-09', '2026-10-09'],
    ]);
  });
});
