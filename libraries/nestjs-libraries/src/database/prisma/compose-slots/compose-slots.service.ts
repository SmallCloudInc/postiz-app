import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { ComposeSlotsRepository } from '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.repository';

dayjs.extend(utc);
dayjs.extend(timezone);

// The posting slots of the X growth desk, in Eastern time. They are fixed in
// code: Social proposes a change, and it lands as a PR to this constant.
export const COMPOSE_SLOTS = {
  timezone: 'America/New_York',
  weekdays: ['08:30', '10:30', '12:30', '14:30', '17:00', '20:00'],
  weekends: ['10:00', '13:00', '16:00', '20:00'],
} as const;

// A post goes out between 3:00 and 17:59 after its slot, never before it:
// a 1 PM slot posts around 1:07 PM.
export const SLOT_JITTER_MIN_SECONDS = 3 * 60;
export const SLOT_JITTER_MAX_SECONDS = 17 * 60 + 59;

export interface ComposeSlot {
  // the ET day and time of the slot, e.g. 2026-12-07 and 13:00
  date: string;
  time: string;
  // the slot itself, in UTC
  slot: Date;
}

@Injectable()
export class ComposeSlotsService {
  constructor(private _composeSlotsRepository: ComposeSlotsRepository) {}

  // The slots of an ET day still ahead of now, in time order. A slot that
  // has started is left out.
  slotsForDay(date: string, now = new Date()): ComposeSlot[] {
    return this.timesForDay(date)
      .map((time) => ({ date, time, slot: this.toUtc(date, time) }))
      .filter(({ slot }) => slot.getTime() > now.getTime());
  }

  // An ET slot as the UTC time to publish at: the slot plus a forward-only
  // jitter of 3:00 to 17:59. A time that isn't one of the day's slots, or a
  // slot that has started, is refused with a 422.
  resolveSlot(
    date: string,
    time: string,
    now = new Date(),
    random: () => number = Math.random
  ): ComposeSlot & { publishDate: Date; jitterSeconds: number } {
    const times = this.timesForDay(date);
    if (!times.includes(time)) {
      throw new UnprocessableEntityException(
        `${time} is not a slot on ${date}. Its slots are ${times.join(', ')} ET`
      );
    }
    const slot = this.toUtc(date, time);
    if (slot.getTime() <= now.getTime()) {
      throw new UnprocessableEntityException(
        `The slot ${this.describeSlot(slot)} has passed`
      );
    }
    const jitterSeconds = this.jitterSeconds(random);
    return {
      date,
      time,
      slot,
      jitterSeconds,
      publishDate: dayjs(slot).add(jitterSeconds, 'second').toDate(),
    };
  }

  // The original post already in the slot on this channel, if any: one
  // whose publish time is between the slot and the end of its jitter.
  // Thread replies and reply cards don't take a slot.
  async findPostInSlot(
    orgId: string,
    integrationId: string,
    slot: Date,
    ignorePostId?: string
  ) {
    const posts = await this._composeSlotsRepository.getPostsInSlot(
      orgId,
      integrationId,
      slot,
      dayjs(slot)
        .add(SLOT_JITTER_MAX_SECONDS + 1, 'second')
        .toDate(),
      ignorePostId
    );
    return posts.find((post) => !this.isReply(post.review?.card));
  }

  // Refuses a slot that already has an original post on the channel with a
  // 422 naming that post, the slot in ET and in UTC.
  async checkSlotFree(
    orgId: string,
    integrationId: string,
    slot: Date,
    ignorePostId?: string
  ) {
    const post = await this.findPostInSlot(
      orgId,
      integrationId,
      slot,
      ignorePostId
    );
    if (!post) {
      return;
    }
    throw new UnprocessableEntityException({
      statusCode: 422,
      message: `The slot ${this.describeSlot(slot)} already has the post ${
        post.id
      } on this channel`,
      postId: post.id,
      slotET: dayjs(slot)
        .tz(COMPOSE_SLOTS.timezone)
        .format('YYYY-MM-DDTHH:mm:ssZ'),
      slotUTC: slot.toISOString(),
    });
  }

  // the slot times of an ET day: weekdays and weekends have their own
  private timesForDay(date: string): readonly string[] {
    const day = dayjs.utc(date);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !day.isValid() ||
      day.format('YYYY-MM-DD') !== date
    ) {
      throw new UnprocessableEntityException(`Invalid date ${date}`);
    }
    return [0, 6].includes(day.day())
      ? COMPOSE_SLOTS.weekends
      : COMPOSE_SLOTS.weekdays;
  }

  private toUtc(date: string, time: string) {
    return dayjs
      .tz(`${date} ${time}`, 'YYYY-MM-DD HH:mm', COMPOSE_SLOTS.timezone)
      .utc()
      .toDate();
  }

  // whole seconds from 3:00 to 17:59, each as likely
  private jitterSeconds(random: () => number) {
    const span = SLOT_JITTER_MAX_SECONDS - SLOT_JITTER_MIN_SECONDS + 1;
    const offset = Math.min(Math.floor(random() * span), span - 1);
    return SLOT_JITTER_MIN_SECONDS + Math.max(offset, 0);
  }

  private isReply(value: string | null | undefined) {
    if (!value) {
      return false;
    }
    try {
      return JSON.parse(value)?.kind === 'reply';
    } catch (err) {
      return false;
    }
  }

  // e.g. "Mon Dec 7, 2026 1:00 PM ET (18:00 UTC)", as review refusals show it
  private describeSlot(slot: Date) {
    return `${dayjs(slot)
      .tz(COMPOSE_SLOTS.timezone)
      .format('ddd MMM D, YYYY h:mm A')} ET (${dayjs(slot)
      .utc()
      .format('HH:mm')} UTC)`;
  }
}
