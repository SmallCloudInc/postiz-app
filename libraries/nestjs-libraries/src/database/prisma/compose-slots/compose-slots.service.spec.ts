import { describe, expect, it, vi } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import {
  COMPOSE_SLOTS,
  ComposeSlotsService,
  SLOT_JITTER_MAX_SECONDS,
  SLOT_JITTER_MIN_SECONDS,
} from './compose-slots.service';
import type { ComposeSlotsRepository } from './compose-slots.repository';

// the repository is replaced by a stub in every test; the service's import of
// it goes through the @gitroom alias, which this spec runs without
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.repository',
  () => ({ ComposeSlotsRepository: class {} })
);

type SlotPost = Awaited<
  ReturnType<ComposeSlotsRepository['getPostsInSlot']>
>[number];

const service = (posts: Partial<SlotPost>[] = []) => {
  const repository = {
    getPostsInSlot: vi.fn().mockResolvedValue(posts),
  };
  return {
    repository,
    slots: new ComposeSlotsService(
      repository as unknown as ComposeSlotsRepository
    ),
  };
};

// a moment well before every slot in these tests
const LONG_AGO = new Date('2026-01-01T00:00:00Z');

const iso = (list: { slot: Date }[]) =>
  list.map(({ slot }) => slot.toISOString());

const refusal = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    return (err as UnprocessableEntityException).getResponse();
  }
  throw new Error('expected a 422');
};

describe('ComposeSlotsService', () => {
  describe('COMPOSE_SLOTS', () => {
    it('has the agreed ET slots', () => {
      expect(COMPOSE_SLOTS.timezone).toBe('America/New_York');
      expect(COMPOSE_SLOTS.weekdays).toEqual([
        '08:30',
        '10:30',
        '12:30',
        '14:30',
        '17:00',
        '20:00',
      ]);
      expect(COMPOSE_SLOTS.weekends).toEqual([
        '10:00',
        '13:00',
        '16:00',
        '20:00',
      ]);
    });
  });

  describe('slotsForDay', () => {
    it('gives a weekday its six slots in UTC (EST)', () => {
      const { slots } = service();
      const day = slots.slotsForDay('2026-12-07', LONG_AGO); // Monday
      expect(day.map((s) => s.time)).toEqual(COMPOSE_SLOTS.weekdays);
      expect(iso(day)).toEqual([
        '2026-12-07T13:30:00.000Z',
        '2026-12-07T15:30:00.000Z',
        '2026-12-07T17:30:00.000Z',
        '2026-12-07T19:30:00.000Z',
        '2026-12-07T22:00:00.000Z',
        // 8 PM ET is the next day in UTC
        '2026-12-08T01:00:00.000Z',
      ]);
    });

    it('gives Saturday and Sunday the weekend slots', () => {
      const { slots } = service();
      expect(
        slots.slotsForDay('2026-12-12', LONG_AGO).map((s) => s.time)
      ).toEqual(COMPOSE_SLOTS.weekends);
      expect(
        slots.slotsForDay('2026-12-13', LONG_AGO).map((s) => s.time)
      ).toEqual(COMPOSE_SLOTS.weekends);
    });

    it('follows the switch to EST on 2026-11-01', () => {
      const { slots } = service();
      // Saturday, still EDT (UTC-4)
      expect(iso(slots.slotsForDay('2026-10-31', LONG_AGO))).toEqual([
        '2026-10-31T14:00:00.000Z',
        '2026-10-31T17:00:00.000Z',
        '2026-10-31T20:00:00.000Z',
        '2026-11-01T00:00:00.000Z',
      ]);
      // Sunday, the switch day: EST (UTC-5) from 2 AM, before every slot
      expect(iso(slots.slotsForDay('2026-11-01', LONG_AGO))).toEqual([
        '2026-11-01T15:00:00.000Z',
        '2026-11-01T18:00:00.000Z',
        '2026-11-01T21:00:00.000Z',
        '2026-11-02T01:00:00.000Z',
      ]);
      // Monday after
      expect(iso(slots.slotsForDay('2026-11-02', LONG_AGO))[0]).toBe(
        '2026-11-02T13:30:00.000Z'
      );
    });

    it('follows the switch to EDT on 2027-03-14', () => {
      const { slots } = service();
      // Saturday, still EST (UTC-5)
      expect(iso(slots.slotsForDay('2027-03-13', LONG_AGO))).toEqual([
        '2027-03-13T15:00:00.000Z',
        '2027-03-13T18:00:00.000Z',
        '2027-03-13T21:00:00.000Z',
        '2027-03-14T01:00:00.000Z',
      ]);
      // Sunday, the switch day: EDT (UTC-4) from 3 AM, before every slot
      expect(iso(slots.slotsForDay('2027-03-14', LONG_AGO))).toEqual([
        '2027-03-14T14:00:00.000Z',
        '2027-03-14T17:00:00.000Z',
        '2027-03-14T20:00:00.000Z',
        '2027-03-15T00:00:00.000Z',
      ]);
      // Monday after
      expect(iso(slots.slotsForDay('2027-03-15', LONG_AGO))[0]).toBe(
        '2027-03-15T12:30:00.000Z'
      );
    });

    it('leaves out the slots that have started', () => {
      const { slots } = service();
      // Monday 12:30 PM ET exactly: 8:30, 10:30 and 12:30 are gone
      const now = new Date('2026-12-07T17:30:00.000Z');
      expect(slots.slotsForDay('2026-12-07', now).map((s) => s.time)).toEqual([
        '14:30',
        '17:00',
        '20:00',
      ]);
      // a day in the past has none
      expect(slots.slotsForDay('2026-12-06', now)).toEqual([]);
    });

    it('refuses a date that is not YYYY-MM-DD', () => {
      const { slots } = service();
      for (const date of ['2026-02-30', '2026-12-1', 'tomorrow', '']) {
        expect(refusal(() => slots.slotsForDay(date, LONG_AGO))).toMatchObject({
          statusCode: 422,
          message: `Invalid date ${date}`,
        });
      }
    });
  });

  describe('resolveSlot', () => {
    const MONDAY_1230 = new Date('2026-12-07T17:30:00.000Z');

    it('adds at least 3:00 when random gives 0', () => {
      const { slots } = service();
      const resolved = slots.resolveSlot(
        '2026-12-07',
        '12:30',
        LONG_AGO,
        () => 0
      );
      expect(resolved.slot).toEqual(MONDAY_1230);
      expect(resolved.jitterSeconds).toBe(180);
      expect(resolved.publishDate.toISOString()).toBe(
        '2026-12-07T17:33:00.000Z'
      );
    });

    it('adds at most 17:59 when random is just under 1', () => {
      const { slots } = service();
      const resolved = slots.resolveSlot(
        '2026-12-07',
        '12:30',
        LONG_AGO,
        () => 0.999999999
      );
      expect(resolved.jitterSeconds).toBe(17 * 60 + 59);
      expect(resolved.publishDate.toISOString()).toBe(
        '2026-12-07T17:47:59.000Z'
      );
    });

    it('stays in range even if random gives 1', () => {
      const { slots } = service();
      expect(
        slots.resolveSlot('2026-12-07', '12:30', LONG_AGO, () => 1)
          .jitterSeconds
      ).toBe(SLOT_JITTER_MAX_SECONDS);
    });

    it('a 1 PM slot posts around 1:07', () => {
      const { slots } = service();
      // Sunday 2026-12-13, 1 PM EST = 18:00 UTC
      const resolved = slots.resolveSlot(
        '2026-12-13',
        '13:00',
        LONG_AGO,
        () => 0.27
      );
      expect(resolved.slot.toISOString()).toBe('2026-12-13T18:00:00.000Z');
      expect(resolved.publishDate.toISOString()).toBe(
        '2026-12-13T18:07:03.000Z'
      );
    });

    it('is never before the slot and within 3:00 to 17:59 over many draws', () => {
      const { slots } = service();
      const seen = new Set<number>();
      for (let i = 0; i < 20000; i++) {
        const { slot, publishDate, jitterSeconds } = slots.resolveSlot(
          '2026-12-07',
          '17:00',
          LONG_AGO
        );
        const diff = (publishDate.getTime() - slot.getTime()) / 1000;
        expect(diff).toBe(jitterSeconds);
        expect(Number.isInteger(diff)).toBe(true);
        expect(diff).toBeGreaterThanOrEqual(SLOT_JITTER_MIN_SECONDS);
        expect(diff).toBeLessThanOrEqual(SLOT_JITTER_MAX_SECONDS);
        seen.add(diff);
      }
      // random seconds, not whole minutes: values off the minute show up
      expect([...seen].some((s) => s % 60 !== 0)).toBe(true);
    });

    it('resolves slots on both DST switch days', () => {
      const { slots } = service();
      expect(
        slots.resolveSlot('2026-11-01', '10:00', LONG_AGO, () => 0).publishDate
      ).toEqual(new Date('2026-11-01T15:03:00.000Z'));
      expect(
        slots.resolveSlot('2027-03-14', '10:00', LONG_AGO, () => 0).publishDate
      ).toEqual(new Date('2027-03-14T14:03:00.000Z'));
    });

    it('refuses a slot that has started, with the slot in ET and UTC', () => {
      const { slots } = service();
      expect(
        refusal(() => slots.resolveSlot('2026-12-07', '12:30', MONDAY_1230))
      ).toMatchObject({
        statusCode: 422,
        message: 'The slot Mon Dec 7, 2026 12:30 PM ET (17:30 UTC) has passed',
      });
      // a minute before it is still fine
      expect(
        slots.resolveSlot(
          '2026-12-07',
          '12:30',
          new Date('2026-12-07T17:29:00.000Z')
        ).slot
      ).toEqual(MONDAY_1230);
    });

    it("refuses a time that is not one of the day's slots", () => {
      const { slots } = service();
      // 13:00 is a weekend slot, not a weekday one
      expect(
        refusal(() => slots.resolveSlot('2026-12-07', '13:00', LONG_AGO))
      ).toMatchObject({
        statusCode: 422,
        message:
          '13:00 is not a slot on 2026-12-07. Its slots are 08:30, 10:30, 12:30, 14:30, 17:00, 20:00 ET',
      });
      expect(() => slots.resolveSlot('2026-12-07', '8:30', LONG_AGO)).toThrow(
        UnprocessableEntityException
      );
    });
  });

  describe('checkSlotFree', () => {
    const SLOT = new Date('2026-12-13T18:00:00.000Z'); // Sun 1 PM ET

    it('reads the channel from the slot to the end of its jitter', async () => {
      const { slots, repository } = service();
      await expect(
        slots.checkSlotFree('org', 'x-channel', SLOT, 'post-moved')
      ).resolves.toBeUndefined();
      expect(repository.getPostsInSlot).toHaveBeenCalledWith(
        'org',
        'x-channel',
        SLOT,
        new Date('2026-12-13T18:18:00.000Z'),
        'post-moved'
      );
    });

    it('refuses a taken slot with a 422 naming the post, in ET and UTC', async () => {
      const { slots } = service([
        {
          id: 'post-1',
          publishDate: new Date('2026-12-13T18:07:12.000Z'),
          review: null,
        },
      ]);
      const err = await slots
        .checkSlotFree('org', 'x-channel', SLOT)
        .catch((e) => e);
      expect(err).toBeInstanceOf(UnprocessableEntityException);
      expect(err.getStatus()).toBe(422);
      expect(err.getResponse()).toEqual({
        statusCode: 422,
        message:
          'The slot Sun Dec 13, 2026 1:00 PM ET (18:00 UTC) already has the post post-1 on this channel',
        postId: 'post-1',
        slotET: '2026-12-13T13:00:00-05:00',
        slotUTC: '2026-12-13T18:00:00.000Z',
      });
    });

    it('gives the ET offset of the day (EDT in summer)', async () => {
      const { slots } = service([{ id: 'post-2', review: { card: null } }]);
      const err = await slots
        .checkSlotFree('org', 'x-channel', new Date('2027-03-14T14:00:00.000Z'))
        .catch((e) => e);
      expect(err.getResponse()).toMatchObject({
        message:
          'The slot Sun Mar 14, 2027 10:00 AM ET (14:00 UTC) already has the post post-2 on this channel',
        slotET: '2027-03-14T10:00:00-04:00',
        slotUTC: '2027-03-14T14:00:00.000Z',
      });
    });

    it('does not count reply cards', async () => {
      const { slots } = service([
        { id: 'reply-1', review: { card: '{"kind":"reply"}' } },
      ]);
      await expect(
        slots.checkSlotFree('org', 'x-channel', SLOT)
      ).resolves.toBeUndefined();
      await expect(
        slots.findPostInSlot('org', 'x-channel', SLOT)
      ).resolves.toBeUndefined();
    });

    it('counts an original post next to a reply card', async () => {
      const { slots } = service([
        { id: 'reply-1', review: { card: '{"kind":"reply"}' } },
        { id: 'post-3', review: { card: '{"format":"how_to"}' } },
      ]);
      await expect(
        slots.findPostInSlot('org', 'x-channel', SLOT)
      ).resolves.toMatchObject({ id: 'post-3' });
    });

    it('counts a post whose card is not JSON', async () => {
      const { slots } = service([{ id: 'post-4', review: { card: 'oops' } }]);
      await expect(
        slots.checkSlotFree('org', 'x-channel', SLOT)
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });

    it('does not count a desk draft, only a queued desk post', async () => {
      const desk = '{"origin":"compose"}';
      const { slots } = service([
        { id: 'draft-1', state: 'DRAFT', review: { card: desk } },
      ]);
      await expect(
        slots.checkSlotFree('org', 'x-channel', SLOT)
      ).resolves.toBeUndefined();

      const queued = service([
        { id: 'draft-1', state: 'DRAFT', review: { card: desk } },
        { id: 'queued-1', state: 'QUEUE', review: { card: desk } },
      ]);
      await expect(
        queued.slots.findPostInSlot('org', 'x-channel', SLOT)
      ).resolves.toMatchObject({ id: 'queued-1' });
    });

    it('counts a draft planned on the board', async () => {
      const { slots } = service([
        { id: 'board-1', state: 'DRAFT', review: { card: null } },
      ]);
      await expect(
        slots.findPostInSlot('org', 'x-channel', SLOT)
      ).resolves.toMatchObject({ id: 'board-1' });
    });
  });

  describe('slotsAhead', () => {
    // Sat Dec 12 2026, 12:00 ET: the 10:00 slot has started
    const NOW = new Date('2026-12-12T17:00:00.000Z');

    it('lists the slots of today and the next days in one read, each with its post', async () => {
      const { slots, repository } = service([
        {
          id: 'queued-1',
          state: 'QUEUE',
          publishDate: new Date('2026-12-13T18:07:00.000Z'), // Sun 1 PM slot
          review: { card: '{"origin":"compose"}' },
        },
      ]);
      const list = await slots.slotsAhead('org', 'x-channel', 2, NOW);

      expect(repository.getPostsInSlot).toHaveBeenCalledTimes(1);
      expect(repository.getPostsInSlot).toHaveBeenCalledWith(
        'org',
        'x-channel',
        new Date('2026-12-12T18:00:00.000Z'), // Sat 1 PM
        new Date('2026-12-14T01:18:00.000Z'), // Sun 8 PM + jitter
        undefined
      );
      expect(
        list.map(({ date, time, post }) => [date, time, post?.id || null])
      ).toEqual([
        ['2026-12-12', '13:00', null],
        ['2026-12-12', '16:00', null],
        ['2026-12-12', '20:00', null],
        ['2026-12-13', '10:00', null],
        ['2026-12-13', '13:00', 'queued-1'],
        ['2026-12-13', '16:00', null],
        ['2026-12-13', '20:00', null],
      ]);
    });
  });

  describe('nextFreeSlot', () => {
    const NOW = new Date('2026-12-12T17:00:00.000Z');

    it('gives the first slot with no post', async () => {
      const { slots } = service([
        {
          id: 'queued-1',
          state: 'QUEUE',
          publishDate: new Date('2026-12-12T18:05:00.000Z'), // Sat 1 PM
          review: null,
        },
      ]);
      const free = await slots.nextFreeSlot('org', 'x-channel', { now: NOW });
      expect(free).toEqual({
        date: '2026-12-12',
        time: '16:00',
        slot: new Date('2026-12-12T21:00:00.000Z'),
      });
    });

    it('gives the first free slot after `after`', async () => {
      const { slots } = service();
      const free = await slots.nextFreeSlot('org', 'x-channel', {
        now: NOW,
        after: new Date('2026-12-13T18:00:00.000Z'),
      });
      expect(free.time).toBe('16:00');
      expect(free.date).toBe('2026-12-13');
    });

    it('refuses with a 422 when no slot is free in the next 30 days', async () => {
      const { slots } = service();
      const err = await slots
        .nextFreeSlot('org', 'x-channel', {
          now: NOW,
          after: new Date('2027-06-01T00:00:00.000Z'),
        })
        .catch((e) => e);
      expect(err).toBeInstanceOf(UnprocessableEntityException);
    });
  });
});
