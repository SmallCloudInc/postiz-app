import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ComposeService } from './compose.service';
import { ComposeSlotsService } from '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.service';

// every collaborator is a stub; their modules are replaced so the spec
// doesn't load Temporal, Prisma or the providers
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/compose/compose.repository',
  () => ({ ComposeRepository: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.repository',
  () => ({ ComposeSlotsRepository: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/posts/posts.service',
  () => ({ PostsService: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.service',
  () => ({ ReviewsService: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service',
  () => ({ GrowthDeskService: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/ideas/ideas.service',
  () => ({ IdeasService: class {} })
);
vi.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({
  IntegrationManager: class {},
}));

const CARD = '{"origin":"compose"}';
// Thu Dec 10 2026, 9:00 AM ET; the day's slots are 8:30 (started), 10:30,
// 12:30, 14:30, 17:00 and 20:00 ET (15:30, 17:30, 19:30, 22:00, 01:00 UTC)
const NOW = new Date('2026-12-10T14:00:00.000Z');
const SLOT = {
  '10:30': new Date('2026-12-10T15:30:00.000Z'),
  '12:30': new Date('2026-12-10T17:30:00.000Z'),
  '14:30': new Date('2026-12-10T19:30:00.000Z'),
  '17:00': new Date('2026-12-10T22:00:00.000Z'),
  '20:00': new Date('2026-12-11T01:00:00.000Z'),
};

const queued = (id: string, slot: Date, publishDate?: Date) => ({
  id,
  group: `group-${id}`,
  state: 'QUEUE' as const,
  publishDate: publishDate || new Date(slot.getTime() + 7 * 60 * 1000),
  deletedAt: null,
  parentPostId: null,
  integrationId: 'desk-x',
  settings: '{"__type":"x","who_can_reply_post":"everyone"}',
  updatedAt: NOW,
  review: { card: CARD, status: 'scheduled', plannedSlot: slot },
});

const draft = (id: string) => ({
  ...queued(id, NOW, NOW),
  state: 'DRAFT' as const,
  review: { card: CARD, status: 'planned', plannedSlot: NOW },
});

type DeskPost = ReturnType<typeof queued> | ReturnType<typeof draft>;

const setup = (posts: DeskPost[]) => {
  const byId = (id: string) => posts.find((p) => p.id === id) || null;
  const repository = {
    getPost: vi.fn(async (_org: string, id: string) => byId(id)),
    getDeskPosts: vi.fn(
      async (_o: string, _i: string, state: string, mark: string) =>
        posts
          .filter(
            (p) =>
              p.state === state &&
              p.publishDate > NOW &&
              p.review.card.includes(mark)
          )
          .sort((a, b) => a.publishDate.getTime() - b.publishDate.getTime())
    ),
    getPublishing: vi.fn(async () => posts),
    getThreads: vi.fn(async () =>
      posts.map((p) => ({
        id: p.id,
        group: p.group,
        parentPostId: null,
        content: `<p>${p.id}</p>`,
        image: '[]',
      }))
    ),
    getIntegration: vi.fn(async () => ({
      id: 'desk-x',
      providerIdentifier: 'x',
    })),
  };
  // the queued posts on the channel are what take slots
  const slotsRepository = {
    getPostsInSlot: vi.fn(
      async (
        _o: string,
        _i: string,
        from: Date,
        to: Date,
        ignorePostId?: string | string[]
      ) =>
        posts
          .filter(
            (p) =>
              p.state === 'QUEUE' &&
              ![].concat((ignorePostId as any) || []).includes(p.id as never) &&
              p.publishDate >= from &&
              p.publishDate < to
          )
          .map((p) => ({ ...p, review: { card: CARD } }))
    ),
  };
  const postsService = {
    mapTypeToPost: vi.fn(async (body: any) => body),
    validatePosts: vi.fn(async () => [
      {
        name: 'X',
        valid: true,
        errors: true,
        emptyContent: false,
        tooLong: false,
      },
    ]),
    createPost: vi.fn(async () => [{ postId: 'new-post' }]),
    changeDate: vi.fn(async () => ({})),
    changePostStatus: vi.fn(async () => ({})),
    publishNow: vi.fn(async () => ({})),
    cancelHold: vi.fn(async () => ({})),
    publishError: vi.fn((error?: string | null) => error || null),
    deletePost: vi.fn(async () => ({})),
  };
  const reviewsService = { saveComposeCard: vi.fn(async () => ({})) };
  const growthDeskService = { deskChannel: vi.fn(async () => 'desk-x') };
  const integrationManager = {
    getSocialIntegration: vi.fn(() => ({
      name: 'X',
      quoteSettings: (url?: string) =>
        !url
          ? { quote_tweet_id: undefined }
          : /\/status\/(\d+)$/.test(url)
          ? { quote_tweet_id: /\/status\/(\d+)$/.exec(url)![1] }
          : undefined,
    })),
  };

  const ideasService = {
    checkEdited: vi.fn(async () => undefined),
    checkPostEdited: vi.fn(async () => undefined),
    checkNotStarted: vi.fn(async () => undefined),
    linkVariation: vi.fn(async () => undefined),
  };
  const service = new ComposeService(
    repository as any,
    new ComposeSlotsService(slotsRepository as any),
    postsService as any,
    reviewsService as any,
    growthDeskService as any,
    integrationManager as any,
    ideasService as any
  );
  return { service, repository, postsService, reviewsService, ideasService };
};

// each post moved, with the slot its card got and its new publish date
const moves = (ctx: ReturnType<typeof setup>) =>
  ctx.reviewsService.saveComposeCard.mock.calls.map((call: any[]) => {
    const [, postId, slot] = call;
    const changed = ctx.postsService.changeDate.mock.calls.find(
      (c: any[]) => c[1] === postId
    ) as any[];
    return { postId, slot, publishDate: new Date(changed[2]) };
  });

const inJitter = (publishDate: Date, slot: Date) => {
  const seconds = (publishDate.getTime() - slot.getTime()) / 1000;
  return seconds >= 180 && seconds <= 17 * 60 + 59;
};

describe('ComposeService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('reorder', () => {
    const queue = () => [
      queued('a', SLOT['10:30']),
      queued('b', SLOT['12:30']),
      queued('c', SLOT['14:30']),
    ];

    it('refuses with a 422 when the ids are not the first N queued posts', async () => {
      for (const postIds of [
        ['b', 'c'], // not the first two
        ['a', 'a'], // a duplicate
        ['a', 'b', 'c', 'd'], // more than the queue
        ['a', 'x'], // unknown
      ]) {
        const ctx = setup(queue());
        const err = await ctx.service
          .reorder('org', { postIds })
          .catch((e) => e);
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        expect(err.getResponse()).toMatchObject({
          statusCode: 422,
          queue: ['a', 'b', 'c'],
        });
        expect(err.getResponse().message).toContain('The queue changed');
        expect(ctx.postsService.changeDate).not.toHaveBeenCalled();
      }
    });

    it('swaps the slots the posts hold, re-rolls their jitter and restarts their workflow', async () => {
      const ctx = setup(queue());
      await ctx.service.reorder('org', { postIds: ['b', 'a'] });

      const done = moves(ctx);
      expect(done.map(({ postId, slot }) => [postId, slot])).toEqual([
        ['a', SLOT['12:30']],
        ['b', SLOT['10:30']],
      ]);
      for (const { publishDate, slot } of done) {
        expect(inJitter(publishDate, slot)).toBe(true);
      }
      // schedule: the workflow is restarted and sleeps until the new date
      expect(
        ctx.postsService.changeDate.mock.calls.map((c: any[]) => c[3])
      ).toEqual(['schedule', 'schedule']);
    });

    it('moves nothing when the order is the same', async () => {
      const ctx = setup(queue());
      await ctx.service.reorder('org', { postIds: ['a', 'b'] });
      expect(ctx.postsService.changeDate).not.toHaveBeenCalled();
    });

    it('refuses to move a post due within 2 minutes', async () => {
      const ctx = setup([
        // its slot is ahead but it was queued for 9:01:30
        queued('a', SLOT['10:30'], new Date('2026-12-10T14:01:30.000Z')),
        queued('b', SLOT['12:30']),
      ]);
      const err = await ctx.service
        .reorder('org', { postIds: ['b', 'a'] })
        .catch((e) => e);
      expect(err).toBeInstanceOf(UnprocessableEntityException);
      expect(err.message).toContain('due within 2 minutes');
      expect(ctx.postsService.changeDate).not.toHaveBeenCalled();
    });
  });

  describe('moveSlot', () => {
    it('top: takes the earliest queued slot, the posts before it move back one slot each', async () => {
      const ctx = setup([
        queued('a', SLOT['10:30']),
        queued('b', SLOT['12:30']),
        queued('c', SLOT['14:30']),
        queued('d', SLOT['17:00']),
      ]);
      await ctx.service.moveSlot('org', 'c', { position: 'top' });

      const done = moves(ctx);
      expect(
        done
          .map(({ postId, slot }) => [postId, slot])
          .sort((x, y) => (x[0] as string).localeCompare(y[0] as string))
      ).toEqual([
        ['a', SLOT['12:30']],
        ['b', SLOT['14:30']],
        ['c', SLOT['10:30']],
      ]);
      // no two posts in one slot, d untouched
      expect(new Set(done.map((m) => m.slot.getTime())).size).toBe(3);
      for (const { publishDate, slot } of done) {
        expect(inJitter(publishDate, slot)).toBe(true);
      }
    });

    it('top: a draft pushes the queue back, the last post to the next free slot', async () => {
      const ctx = setup([
        queued('a', SLOT['10:30']),
        queued('b', SLOT['14:30']),
        queued('c', SLOT['17:00']),
        draft('d'),
      ]);
      await ctx.service.moveSlot('org', 'd', { position: 'top' });

      const done = moves(ctx);
      // the move into a new slot goes first
      expect(done[0]).toMatchObject({ postId: 'c', slot: SLOT['20:00'] });
      expect(
        Object.fromEntries(done.map(({ postId, slot }) => [postId, slot]))
      ).toEqual({
        d: SLOT['10:30'],
        a: SLOT['14:30'],
        b: SLOT['17:00'],
        c: SLOT['20:00'],
      });
      // the draft is queued through changeDate (update) + changePostStatus
      expect(ctx.postsService.changeDate).toHaveBeenCalledWith(
        'org',
        'd',
        expect.any(String),
        'update'
      );
      expect(ctx.postsService.changePostStatus).toHaveBeenCalledWith(
        'org',
        'd',
        'schedule'
      );
    });

    it('top: a post due within 2 minutes stays, the queue after it moves', async () => {
      const ctx = setup([
        // the 8:30 slot has started, it posts at 9:01
        queued(
          'a',
          new Date('2026-12-10T13:30:00.000Z'),
          new Date('2026-12-10T14:01:00.000Z')
        ),
        queued('b', SLOT['10:30']),
        queued('c', SLOT['12:30']),
      ]);
      await ctx.service.moveSlot('org', 'c', { position: 'top' });
      expect(
        Object.fromEntries(moves(ctx).map(({ postId, slot }) => [postId, slot]))
      ).toEqual({ c: SLOT['10:30'], b: SLOT['12:30'] });
    });

    it('top: refuses a queued post whose slot has started', async () => {
      const ctx = setup([
        queued('a', SLOT['10:30']),
        // the 8:30 slot has started, it posts at 9:10
        queued(
          'b',
          new Date('2026-12-10T13:30:00.000Z'),
          new Date('2026-12-10T14:10:00.000Z')
        ),
      ]);
      const err = await ctx.service
        .moveSlot('org', 'b', { position: 'top' })
        .catch((e) => e);
      expect(err).toBeInstanceOf(UnprocessableEntityException);
      expect(err.message).toContain('has started');
      expect(ctx.postsService.changeDate).not.toHaveBeenCalled();
    });

    it('top: refuses when a slot it moves into holds a post outside the queue', async () => {
      const ctx = setup([
        queued('a', SLOT['10:30']),
        queued('b', SLOT['12:30']),
        // a post moved in the calendar into a's slot, its card still at 17:00
        {
          ...queued(
            'stray',
            SLOT['17:00'],
            new Date(SLOT['10:30'].getTime() + 60000)
          ),
          review: {
            card: '{"format":"how_to"}',
            status: 'scheduled',
            plannedSlot: SLOT['17:00'],
          },
        },
      ]);
      await expect(
        ctx.service.moveSlot('org', 'b', { position: 'top' })
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(ctx.postsService.changeDate).not.toHaveBeenCalled();
    });

    it('next: the first free slot', async () => {
      const ctx = setup([queued('a', SLOT['10:30']), draft('d')]);
      await ctx.service.moveSlot('org', 'd', { position: 'next' });
      expect(moves(ctx)).toMatchObject([{ postId: 'd', slot: SLOT['12:30'] }]);
    });

    it('slot: refuses a taken slot and a time that is not a slot', async () => {
      const ctx = setup([queued('a', SLOT['10:30']), draft('d')]);
      await expect(
        ctx.service.moveSlot('org', 'd', {
          slot: SLOT['10:30'].toISOString(),
        })
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      await expect(
        ctx.service.moveSlot('org', 'd', {
          slot: '2026-12-10T15:31:00.000Z',
        })
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(ctx.postsService.changeDate).not.toHaveBeenCalled();
    });

    it('refuses to move a post due within 2 minutes', async () => {
      const ctx = setup([
        queued('a', SLOT['10:30'], new Date('2026-12-10T14:01:59.000Z')),
      ]);
      const err = await ctx.service
        .moveSlot('org', 'a', { position: 'next' })
        .catch((e) => e);
      expect(err).toBeInstanceOf(UnprocessableEntityException);
      expect(err.message).toBe(
        "Post a is due within 2 minutes, it can't be moved or changed"
      );
    });

    it('takes a slot or a position, not both', async () => {
      const ctx = setup([draft('d')]);
      await expect(
        ctx.service.moveSlot('org', 'd', {
          slot: SLOT['10:30'].toISOString(),
          position: 'next',
        })
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('a post started from an idea', () => {
    const body = (mode: string) =>
      ({ parts: [{ text: 'hi' }], mode, variationId: 'v1' } as any);

    it('can be saved as it is, and is linked', async () => {
      const ctx = setup([]);
      await ctx.service.compose('org', body('draft'));
      expect(ctx.ideasService.checkEdited).not.toHaveBeenCalled();
      expect(ctx.ideasService.linkVariation).toHaveBeenCalledWith(
        'org',
        'desk-x',
        'v1',
        'new-post'
      );
    });

    it('writes nothing when its words are unchanged', async () => {
      for (const mode of ['now', 'next']) {
        const ctx = setup([]);
        ctx.ideasService.checkEdited.mockRejectedValue(
          new UnprocessableEntityException()
        );
        await expect(ctx.service.compose('org', body(mode))).rejects.toThrow(
          UnprocessableEntityException
        );
        expect(ctx.postsService.createPost).not.toHaveBeenCalled();
      }
      const ctx = setup([draft('d')]);
      ctx.ideasService.checkPostEdited.mockRejectedValue(
        new UnprocessableEntityException()
      );
      await expect(
        ctx.service.moveSlot('org', 'd', { position: 'next' })
      ).rejects.toThrow(UnprocessableEntityException);
      expect(ctx.postsService.changePostStatus).not.toHaveBeenCalled();
    });
  });

  describe('unschedule', () => {
    it('makes the post a draft again and its card planned', async () => {
      const ctx = setup([queued('a', SLOT['10:30'])]);
      await ctx.service.unschedule('org', 'a');
      expect(ctx.postsService.changePostStatus).toHaveBeenCalledWith(
        'org',
        'a',
        'draft'
      );
      expect(ctx.reviewsService.saveComposeCard).toHaveBeenCalledWith(
        'org',
        'a',
        SLOT['10:30']
      );
    });

    it('refuses a draft', async () => {
      const ctx = setup([draft('d')]);
      await expect(ctx.service.unschedule('org', 'd')).rejects.toBeInstanceOf(
        BadRequestException
      );
    });
  });

  describe('deleteDraft', () => {
    it('deletes a draft and refuses a queued post', async () => {
      const ctx = setup([draft('d'), queued('a', SLOT['10:30'])]);
      await ctx.service.deleteDraft('org', 'd');
      expect(ctx.postsService.deletePost).toHaveBeenCalledWith(
        'org',
        'group-d'
      );
      await expect(ctx.service.deleteDraft('org', 'a')).rejects.toBeInstanceOf(
        BadRequestException
      );
    });
  });

  describe('compose', () => {
    it('saves the draft, writes its card, queues it in the slot, writes the card again', async () => {
      const ctx = setup([]);
      const order: string[] = [];
      ctx.postsService.createPost.mockImplementation(async (_o, body: any) => {
        order.push(`createPost ${body.type}`);
        return [{ postId: 'new-post' }];
      });
      ctx.reviewsService.saveComposeCard.mockImplementation(async () => {
        order.push('card');
        return {};
      });
      ctx.postsService.changePostStatus.mockImplementation(async () => {
        order.push('queue');
        return {};
      });

      await ctx.service.compose('org', {
        parts: [{ text: 'First line\n\nA <b> & c' }, { text: 'Second post' }],
        quoteUrl: 'https://x.com/someone/status/1996069200000000001',
        mode: 'slot',
        slot: SLOT['12:30'].toISOString(),
        settings: { who_can_reply_post: 'everyone' },
      });

      expect(order).toEqual(['createPost draft', 'card', 'queue', 'card']);
      const [, body] = ctx.postsService.createPost.mock.calls[0] as any[];
      expect(body.posts[0].value.map((v: any) => v.content)).toEqual([
        '<p>First line</p><p></p><p>A &lt;b&gt; &amp; c</p>',
        '<p>Second post</p>',
      ]);
      expect(body.posts[0].settings).toEqual({
        who_can_reply_post: 'everyone',
        quote_tweet_id: '1996069200000000001',
      });
      expect(inJitter(new Date(body.date), SLOT['12:30'])).toBe(true);
      expect(ctx.reviewsService.saveComposeCard).toHaveBeenCalledWith(
        'org',
        'new-post',
        SLOT['12:30']
      );
    });

    it('publishes now through publishNow with a 10 second hold, after the card', async () => {
      const ctx = setup([]);
      await ctx.service.compose('org', {
        parts: [{ text: 'Now' }],
        mode: 'now',
      });
      expect(ctx.postsService.publishNow).toHaveBeenCalledWith(
        'org',
        'new-post',
        10
      );
      expect(
        ctx.reviewsService.saveComposeCard.mock.invocationCallOrder[0]
      ).toBeLessThan(ctx.postsService.publishNow.mock.invocationCallOrder[0]);
    });

    it('keeps the slot and publish time of a queued post saved in its slot', async () => {
      const post = queued('a', SLOT['10:30']);
      const ctx = setup([post]);
      await ctx.service.compose('org', {
        postId: 'a',
        parts: [{ text: 'Edited' }],
        mode: 'slot',
        slot: SLOT['10:30'].toISOString(),
      });
      const [, body] = ctx.postsService.createPost.mock.calls[0] as any[];
      expect(body.date).toBe(post.publishDate.toISOString());
      expect(body.posts[0].group).toBe('group-a');
      expect(body.posts[0].value[0].id).toBe('a');
      // saved with type update: no workflow call, nothing restarted
      expect(body.type).toBe('update');
      expect(ctx.postsService.changeDate).not.toHaveBeenCalled();
      expect(ctx.postsService.changePostStatus).not.toHaveBeenCalled();
    });

    it('moves a queued post saved in another slot with one awaited restart', async () => {
      const ctx = setup([queued('a', SLOT['10:30'])]);
      await ctx.service.compose('org', {
        postId: 'a',
        parts: [{ text: 'Later' }],
        mode: 'slot',
        slot: SLOT['14:30'].toISOString(),
      });
      const [, body] = ctx.postsService.createPost.mock.calls[0] as any[];
      expect(body.type).toBe('update');
      expect(ctx.postsService.changeDate).toHaveBeenCalledWith(
        'org',
        'new-post',
        body.date,
        'schedule'
      );
      expect(inJitter(new Date(body.date), SLOT['14:30'])).toBe(true);
      expect(ctx.postsService.changePostStatus).not.toHaveBeenCalled();
    });

    it('takes a queued post saved as a draft out of the queue', async () => {
      const ctx = setup([queued('a', SLOT['10:30'])]);
      await ctx.service.compose('org', {
        postId: 'a',
        parts: [{ text: 'Not yet' }],
        mode: 'draft',
      });
      expect(ctx.postsService.changePostStatus).toHaveBeenCalledWith(
        'org',
        'new-post',
        'draft'
      );
    });

    it('saves a new post as a draft before queueing it', async () => {
      const ctx = setup([]);
      await ctx.service.compose('org', {
        parts: [{ text: 'New' }],
        mode: 'next',
        settings: { who_can_reply_post: 'everyone' },
      });
      const [, body] = ctx.postsService.createPost.mock.calls[0] as any[];
      expect(body.type).toBe('draft');
      expect(ctx.postsService.changePostStatus).toHaveBeenCalledWith(
        'org',
        'new-post',
        'schedule'
      );
    });

    it('at: queues at the exact time he typed, with no jitter', async () => {
      const ctx = setup([]);
      const at = new Date('2026-12-10T18:05:00.000Z');
      await ctx.service.compose('org', {
        parts: [{ text: 'Typed time' }],
        mode: 'at',
        publishAt: at.toISOString(),
        settings: { who_can_reply_post: 'everyone' },
      });
      const [, body] = ctx.postsService.createPost.mock.calls[0] as any[];
      expect(body.date).toBe(at.toISOString());
      expect(ctx.reviewsService.saveComposeCard).toHaveBeenLastCalledWith(
        'org',
        'new-post',
        at
      );
      expect(ctx.postsService.changePostStatus).toHaveBeenCalledWith(
        'org',
        'new-post',
        'schedule'
      );
    });

    it('at: moves a queued post to the typed time with one awaited restart', async () => {
      const ctx = setup([queued('a', SLOT['10:30'])]);
      const at = new Date('2026-12-11T13:45:00.000Z');
      await ctx.service.compose('org', {
        postId: 'a',
        parts: [{ text: 'Moved' }],
        mode: 'at',
        publishAt: at.toISOString(),
      });
      expect(ctx.postsService.changeDate).toHaveBeenCalledWith(
        'org',
        'new-post',
        at.toISOString(),
        'schedule'
      );
    });

    it('at: refuses a time less than 2 minutes away, and saves nothing', async () => {
      const ctx = setup([]);
      await expect(
        ctx.service.compose('org', {
          parts: [{ text: 'Too soon' }],
          mode: 'at',
          publishAt: new Date(NOW.getTime() + 60 * 1000).toISOString(),
        })
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(ctx.postsService.createPost).not.toHaveBeenCalled();
    });

    it('refuses a quoteUrl that is not a post the channel can quote', async () => {
      const ctx = setup([]);
      await expect(
        ctx.service.compose('org', {
          parts: [{ text: 'Quote' }],
          quoteUrl: 'https://example.com/a',
          mode: 'draft',
        })
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(ctx.postsService.createPost).not.toHaveBeenCalled();
    });

    it('refuses to change a queued post due within 2 minutes', async () => {
      const ctx = setup([
        queued('a', SLOT['10:30'], new Date('2026-12-10T14:01:00.000Z')),
      ]);
      await expect(
        ctx.service.compose('org', {
          postId: 'a',
          parts: [{ text: 'Too late' }],
          mode: 'draft',
        })
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });
  });

  describe('publishing', () => {
    const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

    it('gives each post going out its status, with undo until a second before the send', async () => {
      const ctx = setup([
        queued('held', NOW, at(8)),
        queued('late', NOW, at(1)),
        queued('sending', NOW, at(-1)),
        { ...queued('posted', NOW, at(-60)), state: 'PUBLISHED' } as any,
        { ...queued('failed', NOW, at(-60)), state: 'ERROR', error: 'No' } as any,
      ]);
      const { posts } = await ctx.service.getPublishing('org');
      expect(posts.map((p) => [p.postId, p.status, p.undo, p.error])).toEqual([
        ['held', 'queued', true, null],
        ['late', 'queued', false, null],
        ['sending', 'sending', false, null],
        ['posted', 'posted', false, null],
        ['failed', 'failed', false, 'No'],
      ]);
    });

    it('undoes a publish only before the send, then writes the card', async () => {
      const ctx = setup([queued('held', NOW, at(8))]);
      await ctx.service.undoPublish('org', 'held');
      expect(ctx.postsService.cancelHold).toHaveBeenCalledWith(
        'org',
        'held',
        1
      );
      expect(ctx.reviewsService.saveComposeCard).toHaveBeenCalledTimes(1);
    });

    it('reports an undo that comes after the send started', async () => {
      const ctx = setup([queued('sending', NOW, at(-1))]);
      ctx.postsService.cancelHold.mockRejectedValueOnce(
        new ConflictException('Too late to undo')
      );
      await expect(
        ctx.service.undoPublish('org', 'sending')
      ).rejects.toBeInstanceOf(ConflictException);
      expect(ctx.reviewsService.saveComposeCard).not.toHaveBeenCalled();
    });
  });
});
