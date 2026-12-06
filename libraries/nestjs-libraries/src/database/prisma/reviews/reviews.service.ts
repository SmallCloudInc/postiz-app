import {
  BadRequestException,
  Injectable,
  HttpException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { ReviewsRepository } from '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.repository';
import {
  PostsService,
  REVIEW_STATS_WINDOWS,
} from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import {
  PlanDayDto,
  PlanDayPostDto,
  ReviewCardFormat,
} from '@gitroom/nestjs-libraries/dtos/reviews/plan.day.dto';
import {
  GetReviewDto,
  ReviewStatus,
} from '@gitroom/nestjs-libraries/dtos/reviews/get.review.dto';
import {
  PlanRepliesDto,
  PlanReplyDto,
  SaveReplyTextDto,
  SendReplyDto,
} from '@gitroom/nestjs-libraries/dtos/reviews/plan.replies.dto';
import { IngestStatsDto } from '@gitroom/nestjs-libraries/dtos/reviews/ingest.stats.dto';
import { StatsWakeDto } from '@gitroom/nestjs-libraries/dtos/reviews/stats.wake.dto';
import { GetReviewsRangeDto } from '@gitroom/nestjs-libraries/dtos/reviews/get.reviews.range.dto';
import { GetReviewWinnersDto } from '@gitroom/nestjs-libraries/dtos/reviews/get.review.winners.dto';
import { CreatePostDto } from '@gitroom/nestjs-libraries/dtos/posts/create.post.dto';
import { SelectVariantDto } from '@gitroom/nestjs-libraries/dtos/reviews/select.variant.dto';
import { ApproveDayDto } from '@gitroom/nestjs-libraries/dtos/reviews/approve.day.dto';
import { MoveReviewSlotDto } from '@gitroom/nestjs-libraries/dtos/reviews/move.review.slot.dto';
import { findLinks } from '@gitroom/helpers/utils/strip.links';
import { plainTextToPostHtml } from '@gitroom/helpers/utils/sanitize.post.content';
import { stripHtmlValidation } from '@gitroom/helpers/utils/strip.html.validation';
import { State } from '@prisma/client';

dayjs.extend(utc);
dayjs.extend(timezone);

const DEFAULT_TIMEZONE = 'America/New_York';
// slots are stored in UTC; a refusal shows them in Eastern time
const DISPLAY_TIMEZONE = 'America/Toronto';
// the newest snapshots kept per post; each window's snapshot is kept too,
// on top of these
const STATS_HISTORY_LIMIT = 48;
// The metric names ingest-stats stores, and nothing else: the public ones
// read from X, and verifiedImpressions, X's verified Home Timeline figure
// from the creator dashboard, which only Social can push. Postiz never fills
// it, and never copies public impressions into it.
const STATS_METRICS = [
  'impressions',
  'likes',
  'replies',
  'reposts',
  'quotes',
  'bookmarks',
  'profile_clicks',
  'verifiedImpressions',
];
// names the X API or a client may use for a metric: refused with the name to
// send instead, never stored under a second key
const STATS_METRIC_ALIASES: Record<string, string> = {
  impression_count: 'impressions',
  like_count: 'likes',
  reply_count: 'replies',
  retweet_count: 'reposts',
  retweets: 'reposts',
  repost_count: 'reposts',
  quote_count: 'quotes',
  bookmark_count: 'bookmarks',
  user_profile_clicks: 'profile_clicks',
  profileClicks: 'profile_clicks',
  verified_impressions: 'verifiedImpressions',
};
const HOUR = 3600000;
// The windows a card shows next to its latest stats: the first snapshot
// captured at least this long after the post was published, and less than
// half as long again (1h: 1h to 1h30, 24h: 24h to 36h, 7d: 7d to 10d12h).
// A window with no snapshot in it is null, never zero.
// They are REVIEW_STATS_WINDOWS, the ones the stats wake goes out for.

// the overdue banner looks at cards published in this many days, so a missed
// 7d window shows for a week
const STATS_OVERDUE_DAYS = 14;
// Taking off, decided when stats are ingested: the post's newest snapshot is
// from its first 24 hours, it has at least 500 public impressions, and at
// least twice the median latest public impressions of the organization's
// other posts with stats planned in the 30 days before it (at least 3 of
// them, or nothing is flagged). Once set, later snapshots don't clear it.
const TAKING_OFF_WITHIN = 24 * HOUR;
const TAKING_OFF_MIN_IMPRESSIONS = 500;
const TAKING_OFF_RATIO = 2;
const TAKING_OFF_BASELINE_DAYS = 30;
const TAKING_OFF_MIN_BASELINE = 3;
// the winners list ranks by public impressions, then by these added up
export const ENGAGEMENT_METRICS = [
  'likes',
  'replies',
  'reposts',
  'quotes',
  'bookmarks',
];
const WINNERS_DEFAULT_DAYS = 7;
const WINNERS_LIMIT = 5;
// a post approved, edited or scheduled on the board is not overwritten by a
// new plan; only these can be planned again
const REPLANNABLE_STATUSES: ReviewStatus[] = ['planned', 'flagged', 'revising'];
// only these cards can be removed by plan-day, one by one or by replacing
// their day; any other card stays on the board
const REMOVABLE_STATUSES: ReviewStatus[] = ['planned'];
// a reply card he can still dismiss on the board
const DISMISSABLE_STATUSES: ReviewStatus[] = [
  'planned',
  'edited',
  'flagged',
  'revising',
];
// a reply card he can send from the board
const SENDABLE_STATUSES: ReviewStatus[] = [
  'planned',
  'edited',
  'flagged',
  'revising',
];
// the flag a sent reply card gets when another reply to the same post was
// already sent
const ALREADY_REPLIED_FLAG = 'already_replied';
// active reply cards (not dismissed, not published) an ET day can hold
const REPLY_CARDS_PER_DAY = 5;
// approving the day schedules these; flagged and revising cards stay drafts
const SCHEDULABLE_STATUSES: ReviewStatus[] = ['planned', 'edited', 'approved'];
// the same window as postiz-drafts.schedule
const SCHEDULE_MIN_MINUTES = 2;
const SCHEDULE_MAX_DAYS = 92;

// a range read covers at most this many ET days, both ends included
const RANGE_MAX_DAYS = 62;
// cards per page of a range read
const RANGE_PAGE_SIZE = 200;
// where a card's post is: a draft is still planned, a queued post scheduled
const PUBLISH_STATUSES: Record<State, string> = {
  DRAFT: 'planned',
  QUEUE: 'scheduled',
  PUBLISHED: 'published',
  ERROR: 'error',
};

type StatsEntry = { capturedAt: string; metrics: Record<string, number> };
// a card as review reads select it
type ReviewRow = Awaited<
  ReturnType<ReviewsRepository['getReviewsBetween']>
>[number];
// what the card column holds, each field only when plan-day sent it
type ReviewCard = {
  format?: ReviewCardFormat;
  notes?: string;
  source?: string;
  // set when ingest-stats gave a published post its card (SMA-66)
  backfilled?: true;
  // set on the card of a post written in the desk (SMA-74)
  origin?: 'compose';
};
// the card column of a reply suggestion, as plan-replies sent it
type ReplyCard = {
  kind: 'reply';
  // the reply as Social sent it; a card planned before reply drafts kept
  // their links (SMA-69) may have a draft without them
  plannedText: string;
  targetPostId: string;
  targetUrl: string;
  targetText: string;
  authorHandle: string;
  authorFollowers?: number;
  whyReply: string;
};
// a reply written in the desk: his text, and what its card keeps
type DeskReply = Pick<
  PlanReplyDto,
  | 'integrationId'
  | 'text'
  | 'targetPostId'
  | 'targetUrl'
  | 'authorHandle'
  | 'authorFollowers'
  | 'whyReply'
>;
// one problem in a plan-day or plan-replies request; index is the item's
// place in posts (replies), or null for the request itself
type PlanDayError = {
  index: number | null;
  postId?: string;
  slot?: string;
  message: string;
};

@Injectable()
export class ReviewsService {
  private readonly _logger = new Logger(ReviewsService.name);

  constructor(
    private _reviewsRepository: ReviewsRepository,
    private _postsService: PostsService
  ) {}

  // Plans a day of posts in one request: each one is saved as a draft post
  // (never queued or scheduled) with its review row. Posts sent with a postId
  // keep their id; a post sent without one never duplicates a card already in
  // its slot on the same channel, the request is refused instead. `remove`
  // removes planned cards, and `replaceDay` also removes the day's planned
  // cards that are not in the request; other cards of the day stay and are
  // listed as skipped. The whole request is checked before anything is
  // written: when any post fails a check, nothing is planned or removed and
  // the 422 lists every problem of every post, not only the first one.
  async planDay(orgId: string, body: PlanDayDto) {
    const posts = body.posts || [];
    const removeIds = [...new Set(body.remove || [])];
    const errors: PlanDayError[] = [];
    const refuse = (index: number | null, messages: string[]) => {
      const item = index === null ? undefined : posts[index];
      for (const message of messages) {
        errors.push({
          index,
          ...(item?.postId ? { postId: item.postId } : {}),
          ...(item ? { slot: item.slot } : {}),
          message,
        });
      }
    };

    let tz: string | undefined;
    try {
      tz = this.timezone(body.timezone);
    } catch (err) {
      refuse(null, this.inputErrors(err));
    }

    if (!posts.length && !removeIds.length && !body.replaceDay) {
      refuse(null, ['Nothing to plan, remove or replace']);
    }

    // the day replaced, from midnight to midnight in the request's timezone
    let day: { from: Date; to: Date } | undefined;
    if (body.replaceDay) {
      const from = dayjs
        .tz(body.replaceDay, 'YYYY-MM-DD', tz || DEFAULT_TIMEZONE)
        .startOf('day');
      if (from.isValid()) {
        day = { from: from.toDate(), to: from.add(1, 'day').toDate() };
      } else {
        refuse(null, [`Invalid replaceDay ${body.replaceDay}`]);
      }
    }

    const requested = posts.map((p) => p.postId).filter(Boolean) as string[];
    const ids = [...new Set([...requested, ...removeIds])];
    const existing = ids.length
      ? await this._reviewsRepository.getPostsToPlan(orgId, ids)
      : [];

    for (const postId of removeIds) {
      const post = existing.find((p) => p.id === postId);
      const reason = requested.includes(postId)
        ? 'It is also in posts'
        : !post || post.deletedAt
        ? 'It was not found'
        : this.isReply(post.review?.card)
        ? 'It is a reply card, remove it with plan-replies'
        : this.refuseToRemove(
            post.review?.status as ReviewStatus,
            post,
            post.review?.card
          );
      if (reason) {
        errors.push({
          index: null,
          postId,
          message: `Post ${postId} can't be removed. ${reason}`,
        });
      }
    }

    // each post's slot in UTC, when it can be read
    const slots: (Date | undefined)[] = [];
    const planned = await Promise.all(
      posts.map(async (item, index) => {
        const problems: string[] = [];
        const selectedVariant = item.selectedVariant || 'A';
        const content = item.variants[selectedVariant];
        const existingPost = existing.find((p) => p.id === item.postId);

        if (item.postId) {
          const first = posts.findIndex((p) => p.postId === item.postId);
          if (first !== index) {
            problems.push(`Post ${item.postId} is also at posts[${first}]`);
          }
          const reason = this.refuseToPlan(item.postId, existingPost, false);
          if (reason) {
            problems.push(reason);
          }
        }

        if (!content) {
          problems.push(`Variant ${selectedVariant} is selected but empty`);
        }

        // with an unknown timezone (refused above) a slot without an offset
        // is still checked as a date, but not as past or future
        let plannedSlot: Date | undefined;
        try {
          plannedSlot = this.toUtc(item.slot, tz || DEFAULT_TIMEZONE);
        } catch (err) {
          problems.push(...this.inputErrors(err));
        }
        if (
          plannedSlot &&
          (tz || this.hasOffset(item.slot)) &&
          dayjs(plannedSlot).isBefore(dayjs())
        ) {
          problems.push(
            `The slot ${item.slot} is ${this.describeSlot(
              plannedSlot
            )}, which has passed`
          );
        }
        if (
          plannedSlot &&
          day &&
          (plannedSlot < day.from || plannedSlot >= day.to)
        ) {
          problems.push(
            `The slot ${item.slot} is ${this.describeSlot(
              plannedSlot
            )}, not on ${body.replaceDay}, the day being replaced`
          );
        }
        slots[index] = plannedSlot;

        // Approve day refuses a post with a link; every variant is checked
        // because the board can switch to any of them before approving
        for (const variant of ['A', 'B', 'C'] as const) {
          const [link] = findLinks(item.variants[variant]);
          if (link) {
            problems.push(
              `Variant ${variant} has the link ${link}, remove it first`
            );
          }
        }

        let post: CreatePostDto | undefined;
        try {
          post = await this._postsService.mapTypeToPost(
            {
              type: 'draft',
              shortLink: false,
              // a slot that can't be read is already refused; any date lets
              // the integration and its settings be checked too
              date: (plannedSlot || new Date()).toISOString(),
              tags: [],
              posts: [
                {
                  integration: { id: item.integrationId },
                  ...(existingPost?.group ? { group: existingPost.group } : {}),
                  value: [
                    {
                      ...(item.postId ? { id: item.postId } : {}),
                      // an empty selected variant is refused above
                      content: content || item.variants.A,
                      image: [],
                    },
                  ],
                  settings: (item.settings || {}) as any,
                },
              ],
            } as CreatePostDto,
            orgId
          );
        } catch (err) {
          problems.push(...this.inputErrors(err));
        }

        refuse(index, problems);
        if (problems.length || !post || !plannedSlot) {
          return undefined;
        }

        return {
          item,
          post,
          selectedVariant,
          plannedSlot,
          card: this.toCard(item),
          variants: JSON.stringify({
            A: item.variants.A,
            ...(item.variants.B ? { B: item.variants.B } : {}),
            ...(item.variants.C ? { C: item.variants.C } : {}),
          }),
        };
      })
    );

    // The cards in the request's slots and on the day it replaces. Replacing
    // the day removes its planned cards that are not in the request; the
    // others stay and are listed as skipped, with the reason. Reply cards
    // are in no slot, plan-day leaves them alone.
    const inSlots = slots.filter(Boolean) as Date[];
    const cards = (
      inSlots.length || day
        ? await this._reviewsRepository.getCardsToPlanAround(
            orgId,
            inSlots,
            day
          )
        : []
    ).filter((card) => !this.isReply(card.card));
    const toRemove = new Set(removeIds);
    const skipped = [];
    for (const card of cards) {
      if (
        !day ||
        card.plannedSlot < day.from ||
        card.plannedSlot >= day.to ||
        requested.includes(card.postId) ||
        toRemove.has(card.postId)
      ) {
        continue;
      }
      const reason = this.refuseToRemove(
        card.status as ReviewStatus,
        card.post,
        card.card
      );
      if (reason) {
        skipped.push({
          postId: card.postId,
          status: card.status,
          state: card.post.state,
          plannedSlot: card.plannedSlot,
          reason,
        });
      } else {
        toRemove.add(card.postId);
      }
    }

    // One card per slot and channel: a card already in a post's slot on the
    // same channel, in the request or on the board, refuses it rather than
    // being duplicated (a post without a postId is a new card, one with a
    // postId may be moved there). Cards removed by this request don't count.
    posts.forEach((item, index) => {
      const slot = slots[index];
      if (!slot) {
        return;
      }
      const sameSlot = (integrationId: string, other?: Date) =>
        integrationId === item.integrationId &&
        other?.getTime() === slot.getTime();

      const first = posts.findIndex((p, i) =>
        sameSlot(p.integrationId, slots[i])
      );
      if (first !== index) {
        refuse(index, [
          `posts[${first}] is in the same slot on the same channel`,
        ]);
      }

      const card = cards.find(
        (c) =>
          !requested.includes(c.postId) &&
          !toRemove.has(c.postId) &&
          sameSlot(c.post.integrationId, c.plannedSlot)
      );
      if (card) {
        refuse(index, [this.slotTaken(item.slot, slot, card, item.postId)]);
      }
    });

    this.refusePlan(errors, 'posts');

    // removed first, so the slots they free can be planned again
    const removed = [];
    for (const postId of toRemove) {
      const post = existing.find((p) => p.id === postId);
      const card = cards.find((c) => c.postId === postId);
      const plannedSlot = (card?.plannedSlot || post?.review?.plannedSlot)!;
      try {
        await this._reviewsRepository.removePlanned(
          orgId,
          postId,
          REMOVABLE_STATUSES
        );
      } catch (err) {
        // a refused conditional write means it changed since it was read
        if (!(err instanceof BadRequestException)) {
          throw err;
        }
        skipped.push({
          postId,
          status: card?.status || post?.review?.status,
          state: card?.post.state || post?.state,
          plannedSlot,
          reason: 'It changed while removing it, reload the board',
        });
        continue;
      }
      removed.push({ postId, plannedSlot });
    }

    const result = [];
    for (const plan of planned) {
      if (!plan) {
        continue;
      }
      // one createPost per post, so each one gets its own batch and group
      const [created] = await this._postsService.createPost(
        orgId,
        plan.post,
        'API',
        !!plan.item.postId
      );

      const review = await this._reviewsRepository.upsertPlanned(
        orgId,
        created.postId,
        {
          variants: plan.variants,
          selectedVariant: plan.selectedVariant,
          originalText: plan.post.posts[0].value[0].content,
          plannedSlot: plan.plannedSlot,
          card: plan.card,
        }
      );

      const { card, ...planned } = review;
      result.push({
        ...planned,
        ...this.fromCard(card),
        integrationId: created.integration,
        boardUrl: this.boardUrl(this.boardDate(review.plannedSlot)),
      });
    }

    // the board of the day replaced, or else of the ET day of the first slot
    // planned or removed; each post has the board of its own day
    const [first] = [...result, ...removed]
      .map((p) => p.plannedSlot)
      .sort((a, b) => a.getTime() - b.getTime());
    const boardDate =
      (day && body.replaceDay) || (first ? this.boardDate(first) : undefined);

    return {
      ...(day ? { replaceDay: body.replaceDay, timezone: tz } : {}),
      ...(boardDate ? { boardDate, boardUrl: this.boardUrl(boardDate) } : {}),
      posts: result,
      removed,
      skipped,
    };
  }

  // Plans the reply suggestions of an ET day: each one is a draft post (never
  // queued or scheduled) with a review card of kind "reply", on that day but
  // in no slot. Replies with a postId keep their id; `remove` removes planned
  // reply cards. A day holds at most REPLY_CARDS_PER_DAY active reply cards
  // (not dismissed, not published). Like planDay, the whole request is
  // checked first, and a 422 lists every problem before anything is written.
  async planReplies(orgId: string, body: PlanRepliesDto) {
    const replies = body.replies || [];
    const removeIds = [...new Set(body.remove || [])];
    const errors: PlanDayError[] = [];
    const refuse = (index: number | null, messages: string[]) => {
      const item = index === null ? undefined : replies[index];
      for (const message of messages) {
        errors.push({
          index,
          ...(item?.postId ? { postId: item.postId } : {}),
          message,
        });
      }
    };

    // the day, from midnight to midnight in ET; its cards are planned at
    // midnight, the board shows them apart from the slots
    const from = dayjs
      .tz(body.date, 'YYYY-MM-DD', DISPLAY_TIMEZONE)
      .startOf('day');
    const day = from.isValid()
      ? { from: from.toDate(), to: from.add(1, 'day').toDate() }
      : undefined;
    if (!day) {
      refuse(null, [`Invalid date ${body.date}`]);
    } else if (body.date < this.boardDate(new Date())) {
      refuse(null, [`The date ${body.date} has passed`]);
    }

    if (!replies.length && !removeIds.length) {
      refuse(null, ['Nothing to plan or remove']);
    }

    const requested = replies.map((r) => r.postId).filter(Boolean) as string[];
    const ids = [...new Set([...requested, ...removeIds])];
    const existing = ids.length
      ? await this._reviewsRepository.getPostsToPlan(orgId, ids)
      : [];

    for (const postId of removeIds) {
      const post = existing.find((p) => p.id === postId);
      const reason = requested.includes(postId)
        ? 'It is also in replies'
        : !post || post.deletedAt
        ? 'It was not found'
        : !this.isReply(post.review?.card)
        ? 'It is not a reply card, remove it with plan-day'
        : this.refuseToRemove(
            post.review?.status as ReviewStatus,
            post,
            post.review?.card
          );
      if (reason) {
        errors.push({
          index: null,
          postId,
          message: `Post ${postId} can't be removed. ${reason}`,
        });
      }
    }

    const planned = await Promise.all(
      replies.map(async (item, index) => {
        const problems: string[] = [];
        const existingPost = existing.find((p) => p.id === item.postId);

        if (item.postId) {
          const first = replies.findIndex((r) => r.postId === item.postId);
          if (first !== index) {
            problems.push(`Post ${item.postId} is also at replies[${first}]`);
          }
          const reason = this.refuseToPlan(item.postId, existingPost, true);
          if (reason) {
            problems.push(reason);
          }
        }

        let post: CreatePostDto | undefined;
        try {
          post = await this._postsService.mapTypeToPost(
            {
              type: 'draft',
              shortLink: false,
              date: (day?.from || new Date()).toISOString(),
              tags: [],
              posts: [
                {
                  integration: { id: item.integrationId },
                  ...(existingPost?.group ? { group: existingPost.group } : {}),
                  value: [
                    {
                      ...(item.postId ? { id: item.postId } : {}),
                      content: item.text,
                      image: [],
                    },
                  ],
                  settings: {} as any,
                },
              ],
            } as CreatePostDto,
            orgId
          );
        } catch (err) {
          problems.push(...this.inputErrors(err));
        }

        refuse(index, problems);
        if (problems.length || !post || !day) {
          return undefined;
        }
        return { item, post, plannedSlot: day.from };
      })
    );

    // the day's active reply cards once the request is applied: those that
    // stay, the ones re-planned onto it and the new ones
    if (day) {
      const toRemove = new Set(removeIds);
      const active = new Set(
        (
          await this._reviewsRepository.getReviewsBetween(
            orgId,
            day.from,
            day.to
          )
        )
          .filter(
            (card) =>
              this.isReply(card.card) &&
              card.status !== 'dismissed' &&
              card.post.state !== 'PUBLISHED' &&
              !toRemove.has(card.postId)
          )
          .map((card) => card.postId)
      );
      requested
        .filter((postId) =>
          this.isReply(existing.find((p) => p.id === postId)?.review?.card)
        )
        .forEach((postId) => active.add(postId));
      const count = active.size + replies.filter((r) => !r.postId).length;
      if (count > REPLY_CARDS_PER_DAY) {
        refuse(null, [
          `${body.date} would have ${count} active reply cards, at most ${REPLY_CARDS_PER_DAY} are allowed: remove some or plan them on another day`,
        ]);
      }
    }

    this.refusePlan(errors, 'replies');

    const removed = [];
    const skipped = [];
    for (const postId of removeIds) {
      const post = existing.find((p) => p.id === postId);
      const plannedSlot = post?.review?.plannedSlot;
      try {
        await this._reviewsRepository.removePlanned(
          orgId,
          postId,
          REMOVABLE_STATUSES
        );
      } catch (err) {
        // a refused conditional write means it changed since it was read
        if (!(err instanceof BadRequestException)) {
          throw err;
        }
        skipped.push({
          postId,
          status: post?.review?.status,
          state: post?.state,
          plannedSlot,
          reason: 'It changed while removing it, reload the board',
        });
        continue;
      }
      removed.push({ postId, plannedSlot });
    }

    const result = [];
    for (const plan of planned) {
      if (!plan) {
        continue;
      }
      // a reply keeps its links, even on a channel that strips them
      const [created] = await this._postsService.createPost(
        orgId,
        plan.post,
        'API',
        !!plan.item.postId,
        true
      );
      const content = plan.post.posts[0].value[0].content;
      const review = await this._reviewsRepository.upsertPlanned(
        orgId,
        created.postId,
        {
          variants: JSON.stringify({ A: content }),
          selectedVariant: 'A',
          originalText: content,
          plannedSlot: plan.plannedSlot,
          card: this.toReplyCard(plan.item),
        }
      );
      result.push({
        postId: review.postId,
        status: review.status,
        originalText: content,
        ...this.fromReplyCard(review.card),
        integrationId: created.integration,
        boardDate: body.date,
      });
    }

    return {
      boardDate: body.date,
      boardUrl: this.boardUrl(body.date),
      replies: result,
      removed,
      skipped,
    };
  }

  // Dismisses a reply card on the board: it leaves the Replies section and
  // the API can no longer re-plan or remove it. Its draft stays a draft, so
  // nothing is published or deleted.
  async dismissReply(orgId: string, postId: string) {
    const review = await this._reviewsRepository.getReviewForSlot(
      orgId,
      postId
    );
    if (!review) {
      throw new NotFoundException(`Post ${postId} has no review`);
    }
    if (!this.isReply(review.card)) {
      throw new BadRequestException(
        `Post ${postId} is not a reply card, only reply cards can be dismissed`
      );
    }
    const status = review.status as ReviewStatus;
    if (!DISMISSABLE_STATUSES.includes(status)) {
      throw new BadRequestException(
        `Post ${postId} is ${status} on the review board and can't be dismissed`
      );
    }
    if (review.post.state !== 'DRAFT') {
      throw new BadRequestException(
        `Post ${postId} is not a draft (${review.post.state}) and can't be dismissed`
      );
    }
    await this._reviewsRepository.dismissReply(
      orgId,
      postId,
      DISMISSABLE_STATUSES
    );
    return { postId, status: 'dismissed' };
  }

  // Saves his edit of a reply card from the inline editor on the board. The
  // draft is saved through PostsService.createPost like any draft, its links
  // kept even on a channel that strips them, always as a draft, then
  // recorded as the post editor's saves are, so originalText stays and the
  // edit becomes approvedText. Reply cards never open the post editor: it
  // could schedule the draft as a post of its own, not as a reply.
  async saveReplyText(orgId: string, postId: string, body: SaveReplyTextDto) {
    const [post] = await this._reviewsRepository.getPostsToPlan(orgId, [
      postId,
    ]);
    if (!post || post.deletedAt || !post.review) {
      throw new NotFoundException(`Post ${postId} has no review`);
    }
    if (!this.isReply(post.review.card)) {
      throw new BadRequestException(
        `Post ${postId} is not a reply card, edit it in the post editor`
      );
    }
    const status = post.review.status as ReviewStatus;
    if (!DISMISSABLE_STATUSES.includes(status)) {
      throw new BadRequestException(
        `Post ${postId} is ${status} on the review board and can't be edited here`
      );
    }
    if (
      post.state !== 'DRAFT' ||
      post.parentPostId ||
      post.childrenPost.length
    ) {
      throw new BadRequestException(
        `Post ${postId} is not a single draft and can't be edited here`
      );
    }

    const draft = await this._postsService.mapTypeToPost(
      {
        type: 'draft',
        shortLink: false,
        date: post.review.plannedSlot.toISOString(),
        tags: [],
        posts: [
          {
            integration: { id: post.integrationId },
            group: post.group,
            value: [{ id: postId, content: body.text, image: [] }],
            settings: {} as any,
          },
        ],
      } as CreatePostDto,
      orgId
    );
    // a reply keeps its links, even on a channel that strips them
    await this._postsService.createPost(orgId, draft, 'WEB', true, true);
    return this.recordEditorSave(orgId, postId);
  }

  // Send on a reply card (SMA-69), the only way a reply goes out: after his
  // confirm, it publishes the card's text now as a reply to the card's target
  // post. The text is his edit, else the reply as Social planned it (links
  // kept), saved back to the draft first. The post it answers is looked up
  // on the channel: deleted or unreachable is a 422 and nothing is sent.
  // Another sent reply to the same post doesn't block it, the card is
  // flagged. A dry run makes the same checks and sends nothing, for the
  // confirm step. Once published, the post workflow fills the release fields
  // and PostsService.startReviewStats wakes Social as for any reviewed post.
  // The desk (SMA-84) has just saved his text in the draft, so it isn't saved
  // again here, and passes publishDate to send it later.
  async sendReply(
    orgId: string,
    postId: string,
    body: SendReplyDto,
    desk?: { publishDate?: Date }
  ) {
    const review = await this._reviewsRepository.getReplyToSend(orgId, postId);
    if (!review) {
      throw new NotFoundException(`Post ${postId} has no review`);
    }
    if (!this.isReply(review.card)) {
      throw new BadRequestException(
        `Post ${postId} is not a reply card, only reply cards can be sent`
      );
    }
    const status = review.status as ReviewStatus;
    if (!SENDABLE_STATUSES.includes(status)) {
      throw new BadRequestException(
        `Post ${postId} is ${status} on the review board and can't be sent`
      );
    }
    const { post } = review;
    if (
      post.state !== 'DRAFT' ||
      post.parentPostId ||
      post.childrenPost.length
    ) {
      throw new BadRequestException(
        `Post ${postId} is not a single draft and can't be sent`
      );
    }

    const card = this.fromReplyCard(review.card);
    if (!card.targetPostId) {
      throw new UnprocessableEntityException(
        `Post ${postId} has no post to reply to`
      );
    }
    const text = (
      review.approvedText ??
      card.plannedText ??
      review.originalText
    ).trim();
    if (!text) {
      throw new UnprocessableEntityException(`Post ${postId} has no text`);
    }

    const { settings, alreadyReplied } = await this.checkReplyTarget(
      orgId,
      post.integrationId,
      card.targetPostId,
      postId
    );

    if (body.dryRun) {
      return {
        postId,
        dryRun: true,
        text,
        targetPostId: card.targetPostId,
        targetUrl: card.targetUrl,
        alreadyReplied,
      };
    }

    if (!desk) {
      // the draft gets the text that is sent, links kept
      const draft = await this._postsService.mapTypeToPost(
        {
          type: 'draft',
          shortLink: false,
          date: review.plannedSlot.toISOString(),
          tags: [],
          posts: [
            {
              integration: { id: post.integrationId },
              group: post.group,
              value: [{ id: postId, content: text, image: [] }],
              settings: {} as any,
            },
          ],
        } as CreatePostDto,
        orgId
      );
      await this._postsService.createPost(orgId, draft, 'WEB', true, true);
    }

    const flags = this.parse<string[]>(review.flags, []);
    await this._reviewsRepository.sendReply(
      orgId,
      postId,
      {
        settings,
        publishDate: desk?.publishDate,
        ...(alreadyReplied && !flags.includes(ALREADY_REPLIED_FLAG)
          ? { flags: JSON.stringify([...flags, ALREADY_REPLIED_FLAG]) }
          : {}),
      },
      SENDABLE_STATUSES
    );

    // The post is QUEUE from here, as in approveDay; a QUEUE post whose
    // workflow didn't start is picked up by the missing posts workflow.
    try {
      await this._postsService.startWorkflow(
        post.integration.providerIdentifier.split('-')[0].toLowerCase(),
        postId,
        orgId,
        'QUEUE'
      );
    } catch (err) {}

    return {
      postId,
      status: 'scheduled',
      state: 'QUEUE',
      targetPostId: card.targetPostId,
      alreadyReplied,
    };
  }

  // The post a reply answers, looked up on the channel (throws the 422 when
  // it is gone), and whether another reply to it was already sent.
  private async checkReplyTarget(
    orgId: string,
    integrationId: string,
    targetPostId: string,
    postId = ''
  ) {
    const settings = await this._postsService.prepareReply(
      orgId,
      integrationId,
      targetPostId
    );
    const alreadyReplied = !!(await this._reviewsRepository.countSentRepliesTo(
      orgId,
      postId,
      targetPostId
    ));
    return { settings, alreadyReplied };
  }

  // The confirm step of a reply written in the desk (SMA-84): sendReply's
  // checks, before it has a draft or a card. Writes nothing.
  async checkDeskReply(orgId: string, reply: DeskReply) {
    await this.checkReplyLength(orgId, reply);
    const { alreadyReplied } = await this.checkReplyTarget(
      orgId,
      reply.integrationId,
      reply.targetPostId
    );
    return { alreadyReplied };
  }

  // Sends a reply written in the desk (SMA-84), now or at publishDate: its
  // draft and its reply card are created here, at send time, then sendReply
  // makes its checks and queues it. `created` runs once the draft exists,
  // before it can be queued. The card is on the ET day the reply goes out.
  // A refusal removes the draft and the card again; `removed` tells the
  // caller, so a reply that may have been queued is never sent again.
  async sendDeskReply(
    orgId: string,
    reply: DeskReply,
    options: {
      publishDate?: Date;
      created: (postId: string) => Promise<unknown>;
      removed: () => Promise<unknown>;
    }
  ) {
    const content = plainTextToPostHtml(reply.text);
    const plannedSlot = dayjs(options.publishDate || new Date())
      .tz(DISPLAY_TIMEZONE)
      .startOf('day')
      .toDate();
    let postId: string | undefined;
    try {
      await this.checkReplyLength(orgId, reply);
      const draft = await this._postsService.mapTypeToPost(
        {
          type: 'draft',
          shortLink: false,
          date: plannedSlot.toISOString(),
          tags: [],
          posts: [
            {
              integration: { id: reply.integrationId },
              value: [{ content, image: [] }],
              settings: {} as any,
            },
          ],
        } as unknown as CreatePostDto,
        orgId
      );
      // a reply keeps its links, even on a channel that strips them
      const [created] = await this._postsService.createPost(
        orgId,
        draft,
        'WEB',
        false,
        true
      );
      postId = created.postId as string;
      await this._reviewsRepository.upsertPlanned(orgId, postId, {
        variants: JSON.stringify({ A: reply.text }),
        selectedVariant: 'A',
        originalText: reply.text,
        plannedSlot,
        card: this.toReplyCard({ ...reply, targetText: '' }),
      });
      await options.created(postId);
      return await this.sendReply(
        orgId,
        postId,
        {},
        { publishDate: options.publishDate }
      );
    } catch (err) {
      try {
        if (postId) {
          await this._reviewsRepository.removePlanned(
            orgId,
            postId,
            REMOVABLE_STATUSES
          );
        }
        await options.removed();
      } catch (cleanup) {
        this._logger.error(
          `Reply ${postId} to ${reply.targetPostId} was not taken back`,
          cleanup as Error
        );
      }
      throw err;
    }
  }

  // where the desk's replies are: queued, published with their link, failed
  async getDeskReplies(orgId: string, postIds: string[]) {
    const replies = postIds.length
      ? await this._reviewsRepository.getReplies(orgId, postIds)
      : [];
    return replies
      .filter((reply) => this.isReply(reply.card))
      .map(({ postId, originalText, approvedText, post }) => ({
        postId,
        text: approvedText ?? originalText,
        state: post.state,
        publishDate: post.publishDate,
        releaseURL: this.release(post).releaseURL,
      }));
  }

  // Cancels a reply scheduled in the desk, unless it publishes before
  // `after`: the post and its card are removed and its workflow stops.
  async cancelDeskReply(orgId: string, postId: string, after: Date) {
    const review = await this._reviewsRepository.getReplyToSend(orgId, postId);
    if (!review || !this.isReply(review.card)) {
      throw new NotFoundException(`Post ${postId} has no reply card`);
    }
    await this._reviewsRepository.cancelReply(orgId, postId, after);
    await this._postsService.startWorkflow(
      review.post.integration.providerIdentifier.split('-')[0].toLowerCase(),
      postId,
      orgId,
      'DRAFT'
    );
    return { text: review.approvedText ?? review.originalText };
  }

  // a reply the channel would refuse for its length is a 422 here
  private async checkReplyLength(orgId: string, reply: DeskReply) {
    const [validation] = await this._postsService.validatePosts(orgId, [
      {
        integration: { id: reply.integrationId },
        value: [{ content: plainTextToPostHtml(reply.text), image: [] }],
        settings: {},
      },
    ]);
    if (validation.emptyContent || validation.tooLong) {
      throw new UnprocessableEntityException(
        validation.emptyContent
          ? 'Write your reply first'
          : `The maximum characters is ${validation.maximumCharacters}`
      );
    }
  }

  async getReview(orgId: string, query: GetReviewDto) {
    const tz = this.timezone(query.timezone);
    const date = query.date || dayjs().tz(tz).format('YYYY-MM-DD');
    const from = dayjs.tz(date, 'YYYY-MM-DD', tz).startOf('day');
    if (!from.isValid()) {
      throw new BadRequestException(`Invalid date ${date}`);
    }

    const reviews = await this._reviewsRepository.getReviewsBetween(
      orgId,
      from.toDate(),
      from.add(1, 'day').toDate(),
      query.status
    );

    return {
      date,
      timezone: tz,
      boardUrl: this.boardUrl(date),
      posts: reviews
        .filter((review) => !this.isReply(review.card))
        .map((review) => this.postCard(review)),
      // the day's reply suggestions, dismissed ones included (with their
      // status), apart from the posts: they are in no slot
      replies: reviews
        .filter((review) => this.isReply(review.card))
        .map((review) => this.replyCard(review)),
    };
  }

  // Every card of the ET board days `from` to `to` (both included, at most
  // RANGE_MAX_DAYS), for an audit over weeks: each card as getReview returns
  // it, plus its board day, its times in ET, its publish status, and its
  // hook and final text. Posts and replies stay apart. Read-only: one query
  // per page, nothing written, no provider called. Pages hold RANGE_PAGE_SIZE
  // cards of both kinds in date then slot order, so a page filtered by
  // `kind` can hold fewer, even none; keep reading until `nextCursor` is null.
  async getReviewsRange(orgId: string, query: GetReviewsRangeDto) {
    for (const date of [query.from, query.to]) {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        dayjs.utc(date, 'YYYY-MM-DD').format('YYYY-MM-DD') !== date
      ) {
        throw new UnprocessableEntityException(
          `Invalid date ${date}, expected YYYY-MM-DD`
        );
      }
    }
    const days = dayjs.utc(query.to).diff(dayjs.utc(query.from), 'day') + 1;
    if (days < 1) {
      throw new UnprocessableEntityException(
        `from ${query.from} is after to ${query.to}`
      );
    }
    if (days > RANGE_MAX_DAYS) {
      throw new UnprocessableEntityException(
        `The range has ${days} days, at most ${RANGE_MAX_DAYS} can be read at once`
      );
    }

    const kind = query.kind || 'all';
    // each end is a midnight in ET, so a clock change in between is kept
    const midnight = (date: string) =>
      dayjs.tz(date, 'YYYY-MM-DD', DISPLAY_TIMEZONE).toDate();
    const reviews = await this._reviewsRepository.getReviewsPage(
      orgId,
      midnight(query.from),
      midnight(dayjs.utc(query.to).add(1, 'day').format('YYYY-MM-DD')),
      RANGE_PAGE_SIZE + 1,
      query.cursor ? this.fromRangeCursor(query.cursor) : undefined
    );
    const page = reviews.slice(0, RANGE_PAGE_SIZE);
    const last = page[page.length - 1];
    const cards = page.map(({ createdAt, ...review }) => review);

    return {
      from: query.from,
      to: query.to,
      timezone: DISPLAY_TIMEZONE,
      kind,
      posts:
        kind === 'reply'
          ? []
          : cards
              .filter((review) => !this.isReply(review.card))
              .map((review) => {
                const card = this.postCard(review);
                return {
                  ...this.rangeFields(review),
                  ...card,
                  // replies carry kind: 'reply' already
                  kind: 'post' as const,
                  hook: {
                    variant: card.selectedVariant,
                    text: card.variants[card.selectedVariant] ?? null,
                  },
                  finalText:
                    card.approvedText ??
                    card.variants[card.selectedVariant] ??
                    card.originalText,
                  edited: card.approvedText !== null,
                };
              }),
      replies:
        kind === 'post'
          ? []
          : cards
              .filter((review) => this.isReply(review.card))
              .map((review) => {
                const card = this.replyCard(review);
                return {
                  ...this.rangeFields(review),
                  ...card,
                  // what Send publishes (or published), as sendReply picks it
                  finalText:
                    card.approvedText ?? card.plannedText ?? card.originalText,
                  edited: card.approvedText !== null,
                };
              }),
      nextCursor:
        reviews.length > RANGE_PAGE_SIZE && last
          ? this.toRangeCursor(last)
          : null,
    };
  }

  // The winners of a period on the board: the posts planned in the `days`
  // days ending with `date` that have ingested stats, ranked by their latest
  // public impressions, then by their engagements. Posts without stats are
  // left out rather than ranked as zero.
  async getWinners(orgId: string, query: GetReviewWinnersDto) {
    const tz = this.timezone(query.timezone);
    const date = query.date || dayjs().tz(tz).format('YYYY-MM-DD');
    const days = query.days || WINNERS_DEFAULT_DAYS;
    // each end is a midnight in tz, so a clock change in between is kept
    const day = (shift: number) =>
      dayjs.tz(
        dayjs.utc(date).add(shift, 'day').format('YYYY-MM-DD'),
        'YYYY-MM-DD',
        tz
      );
    const from = day(1 - days);
    const to = day(1);
    if (!dayjs.utc(date, 'YYYY-MM-DD').isValid() || !from.isValid()) {
      throw new BadRequestException(`Invalid date ${date}`);
    }

    const reviews = await this._reviewsRepository.getReviewsWithStats(
      orgId,
      from.toDate(),
      to.toDate()
    );

    const posts = reviews
      .map(({ post, variants, selectedVariant, approvedText, ...review }) => {
        const latestStats = this.parse<Record<string, number> | null>(
          review.latestStats,
          null
        );
        return {
          ...review,
          latestStats,
          impressions: this.metric(latestStats, 'impressions'),
          engagements: this.engagements(latestStats),
          text:
            approvedText ??
            this.parse<Record<string, string>>(variants, {})[selectedVariant] ??
            '',
          integrationId: post.integrationId,
          publishDate: post.publishDate,
          ...this.release(post),
        };
      })
      .filter((post) => post.latestStats)
      .sort(
        (a, b) =>
          (b.impressions ?? -1) - (a.impressions ?? -1) ||
          (b.engagements ?? -1) - (a.engagements ?? -1)
      )
      .slice(0, WINNERS_LIMIT);

    return {
      from: from.format('YYYY-MM-DD'),
      to: date,
      days,
      timezone: tz,
      posts,
    };
  }

  // The cards published in the last STATS_OVERDUE_DAYS days with an overdue
  // stats window, newest first, for the banner on the board and on /insights.
  async getStatsOverdue(orgId: string) {
    const reviews = await this._reviewsRepository.getPublishedReviewsSince(
      orgId,
      dayjs().subtract(STATS_OVERDUE_DAYS, 'day').toDate()
    );

    return {
      days: STATS_OVERDUE_DAYS,
      posts: reviews
        .filter((review) => !this.fromCard(review.card).backfilled)
        .map((review) => ({
          postId: review.postId,
          boardDate: this.boardDate(review.plannedSlot),
          text:
            review.approvedText ??
            this.parse<Record<string, string>>(review.variants, {})[
              review.selectedVariant
            ] ??
            review.originalText,
          windows: Object.entries(
            this.statsDue(review.post, review.statsUpdatedAt) || {}
          )
            .filter(([, { overdue }]) => overdue)
            .map(([window, { dueAt }]) => ({ window, dueAt })),
        }))
        .filter(({ windows }) => windows.length),
    };
  }

  // One stats wake on demand, see PostsService.wakeReviewStats
  wakeStats(orgId: string, postId: string, query: StatsWakeDto) {
    return this._postsService.wakeReviewStats(orgId, postId, query.window);
  }

  // Chooses hook variant A, B or C on the board: the draft post gets that
  // variant's text and keeps its id. Only a draft whose review can still be
  // planned again takes it, so an approved, edited or scheduled post isn't
  // overwritten.
  async selectVariant(orgId: string, postId: string, body: SelectVariantDto) {
    const review = await this._reviewsRepository.getReviewForVariant(
      orgId,
      postId
    );
    if (!review) {
      throw new NotFoundException(`Post ${postId} has no review`);
    }
    if (this.isReply(review.card)) {
      throw new BadRequestException(
        `Post ${postId} is a reply card, it has no hook variants`
      );
    }
    if (this.isCompose(review.card)) {
      throw new BadRequestException(
        `Post ${postId} was written in the desk, it has no hook variants`
      );
    }
    const status = review.status as ReviewStatus;
    if (!REPLANNABLE_STATUSES.includes(status)) {
      throw new BadRequestException(
        `Post ${postId} is ${status} on the review board, its variant can't change`
      );
    }
    if (review.post.state !== 'DRAFT' || review.post.parentPostId) {
      throw new BadRequestException(
        `Post ${postId} is not a single draft, its variant can't change`
      );
    }

    const content = this.parse<Record<string, string>>(review.variants, {})[
      body.variant
    ];
    if (!content) {
      throw new BadRequestException(`Variant ${body.variant} is empty`);
    }

    await this._reviewsRepository.selectVariant(
      orgId,
      postId,
      body.variant,
      content,
      REPLANNABLE_STATUSES
    );

    return { postId, selectedVariant: body.variant };
  }

  // Records what the post editor saved for a card. The editor saves the post
  // itself, with the same /posts request as the calendar, so a channel that
  // strips links (X with STRIP_LINKS_FROM_X_POSTS) has them stripped there;
  // this reads the post back. A text that differs from the card's becomes the
  // approved text next to the untouched original text, and a post the editor
  // took out of drafts (scheduled or posted) is scheduled on the board too; a
  // scheduled card saved back as a draft can be approved again. The card's
  // slot follows the date set in the editor, so Approve day schedules the
  // post at that time. Nothing here schedules or approves a post.
  async recordEditorSave(orgId: string, postId: string) {
    const review = await this._reviewsRepository.getReviewForEditor(
      orgId,
      postId
    );
    if (!review) {
      throw new NotFoundException(`Post ${postId} has no review`);
    }
    // a post written in the desk has no edit next to an original: its card
    // takes the saved text as his text, and keeps its nominal slot
    if (this.isCompose(review.card)) {
      return this.saveComposeCard(orgId, postId, review.plannedSlot);
    }

    // the editor saves HTML, the review keeps plain text like plan-day sends
    const text = this.plainText(review.post.content);
    // the editor may lay out the blank lines differently, that isn't an edit
    const words = (value: string) => value.replace(/\s+/g, ' ').trim();
    const changed =
      !!text &&
      words(text) !== words(review.approvedText ?? review.originalText);
    const status =
      review.post.state !== 'DRAFT'
        ? 'scheduled'
        : changed
        ? 'edited'
        : review.status === 'scheduled'
        ? 'approved'
        : review.status;
    // a reply card is in no slot, it stays on its day whatever date the
    // editor sets
    const moved =
      !this.isReply(review.card) &&
      review.post.publishDate.getTime() !== review.plannedSlot.getTime();

    if (!changed && !moved && status === review.status) {
      return {
        postId,
        status,
        approvedText: review.approvedText,
        plannedSlot: review.plannedSlot,
      };
    }

    return this._reviewsRepository.recordEditorSave(orgId, postId, {
      status,
      ...(changed ? { approvedText: text } : {}),
      ...(moved ? { plannedSlot: review.post.publishDate } : {}),
    });
  }

  // Gives a post written in the desk its card, or brings the card up to
  // date after another save (SMA-74), so it gets its stats wakes like any
  // card. Called once the post itself is saved, queued or published: its
  // text (the first part of a thread) is variant A and the original text,
  // as plain text like the other cards keep; a draft's card is planned, a
  // post taken out of drafts is scheduled. plannedSlot is the nominal slot
  // he picked (now for Post now); the post's publishDate keeps the jittered
  // time it goes out at. Only a card of the desk is written: a card planned
  // on the board or given by ingest-stats is refused and left as it was.
  async saveComposeCard(orgId: string, postId: string, plannedSlot: Date) {
    const post = await this._reviewsRepository.getPostToCompose(orgId, postId);
    if (!post || post.deletedAt) {
      throw new NotFoundException(`Post ${postId} not found`);
    }
    if (post.parentPostId) {
      throw new BadRequestException(
        `Post ${postId} is part of a thread, its first post has the card`
      );
    }
    if (post.review && !this.isCompose(post.review.card)) {
      throw new BadRequestException(
        `Post ${postId} has a card on the review board, it wasn't written in the desk`
      );
    }

    const text = this.plainText(post.content);
    const card: ReviewCard = { origin: 'compose' };
    const review = await this._reviewsRepository.upsertCompose(orgId, postId, {
      variants: JSON.stringify({ A: text }),
      originalText: text,
      status: post.state === 'DRAFT' ? 'planned' : 'scheduled',
      plannedSlot,
      card: JSON.stringify(card),
    });

    const { card: saved, ...rest } = review;
    return { ...rest, ...this.fromCard(saved) };
  }

  // Approve day: the human go for a day on the board. Every single draft card
  // that is planned, edited or approved is scheduled at its planned slot, with
  // the guards of postiz-drafts.schedule (a draft, no links, 2 minutes to 92
  // days ahead), so nothing is published immediately. Each card stands alone:
  // the result says which ones are now QUEUE and which were refused and why.
  // A dry run makes the same checks and writes nothing, for the confirm step.
  async approveDay(orgId: string, body: ApproveDayDto) {
    const tz = this.timezone(body.timezone);
    const from = dayjs.tz(body.date, 'YYYY-MM-DD', tz).startOf('day');
    if (!from.isValid()) {
      throw new BadRequestException(`Invalid date ${body.date}`);
    }

    // reply cards are never scheduled with the day
    const reviews = (
      await this._reviewsRepository.getReviewsToSchedule(
        orgId,
        from.toDate(),
        from.add(1, 'day').toDate()
      )
    ).filter((review) => !this.isReply(review.card));

    const scheduled = [];
    const refused = [];
    const alreadyScheduled = [];
    for (const review of reviews) {
      const status = review.status as ReviewStatus;
      const { post } = review;

      if (status === 'scheduled') {
        alreadyScheduled.push({
          postId: review.postId,
          state: post.state,
          publishDate: post.publishDate,
        });
        continue;
      }

      // a post written in the desk is queued from the desk, at its jittered
      // time, never at its card's slot
      const reason = this.isCompose(review.card)
        ? 'It was written in the desk, schedule it there'
        : this.refuseToSchedule(status, post, review.plannedSlot);
      if (reason) {
        refused.push({
          postId: review.postId,
          status,
          state: post.state,
          publishDate: review.plannedSlot,
          reason,
        });
        continue;
      }

      if (body.dryRun) {
        scheduled.push({
          postId: review.postId,
          state: post.state,
          publishDate: review.plannedSlot,
        });
        continue;
      }

      try {
        await this._reviewsRepository.scheduleReview(
          orgId,
          review.postId,
          review.plannedSlot,
          SCHEDULABLE_STATUSES
        );
      } catch (err) {
        // A refused conditional write means it changed since it was read
        // (e.g. a second press scheduled it first); anything else failed.
        // Either way it is reported as it is now, not as it was.
        const changed = err instanceof BadRequestException;
        if (!changed) {
          this._logger.error(
            `Approve day could not schedule post ${review.postId}`,
            err instanceof Error ? err.stack : String(err)
          );
        }
        const now = await this._reviewsRepository
          .getReviewState(orgId, review.postId)
          .catch(() => null);
        if (now?.status === 'scheduled') {
          alreadyScheduled.push({
            postId: review.postId,
            state: now.post.state,
            publishDate: now.post.publishDate,
          });
        } else {
          refused.push({
            postId: review.postId,
            status: now?.status || status,
            state: now?.post.state || post.state,
            publishDate: now?.post.publishDate || review.plannedSlot,
            reason: changed
              ? 'It changed while scheduling, reload the board'
              : 'Could not schedule it, try again',
          });
        }
        continue;
      }

      // The post is QUEUE from here. startWorkflow only waits for the slot
      // (the post workflow sleeps until publishDate), and a QUEUE post whose
      // workflow didn't start is picked up by the missing posts workflow.
      try {
        await this._postsService.startWorkflow(
          post.integration.providerIdentifier.split('-')[0].toLowerCase(),
          review.postId,
          orgId,
          'QUEUE'
        );
      } catch (err) {}

      scheduled.push({
        postId: review.postId,
        state: 'QUEUE',
        publishDate: review.plannedSlot,
      });
    }

    return {
      date: body.date,
      timezone: tz,
      dryRun: !!body.dryRun,
      scheduled,
      refused,
      alreadyScheduled,
    };
  }

  // A plan request's problems as one 422, every one of them listed: each
  // message names the item (`posts[1]: ...`), errors has them as objects.
  private refusePlan(errors: PlanDayError[], list: 'posts' | 'replies') {
    if (!errors.length) {
      return;
    }
    errors.sort((a, b) => (a.index ?? -1) - (b.index ?? -1));
    throw new UnprocessableEntityException({
      statusCode: 422,
      error: 'Unprocessable Entity',
      message: errors.map(({ index, message }) =>
        index === null ? message : `${list}[${index}]: ${message}`
      ),
      errors,
    });
  }

  // why an existing post can't be planned again, or nothing when it can;
  // plan-replies (reply) only re-plans reply cards, plan-day only the others
  private refuseToPlan(
    postId: string,
    post:
      | {
          state: string;
          deletedAt: Date | null;
          parentPostId: string | null;
          review: { status: string; card: string | null } | null;
        }
      | undefined,
    reply: boolean
  ) {
    if (!post || post.deletedAt) {
      return `Post ${postId} not found`;
    }
    const isReply = this.isReply(post.review?.card);
    if (reply && !isReply) {
      return `Post ${postId} is not a reply card, plan it with plan-day`;
    }
    if (!reply && isReply) {
      return `Post ${postId} is a reply card, plan it with plan-replies`;
    }
    if (this.isCompose(post.review?.card)) {
      return `Post ${postId} was written in the desk and can't be planned`;
    }
    if (post.parentPostId) {
      return `Post ${postId} is part of a thread, only single posts can be planned`;
    }
    if (post.state !== 'DRAFT') {
      return `Post ${postId} is not a draft (${post.state}), only drafts can be planned again`;
    }
    const status = post.review?.status as ReviewStatus | undefined;
    if (status && !REPLANNABLE_STATUSES.includes(status)) {
      return `Post ${postId} is ${status} on the review board and can't be planned again`;
    }
    return undefined;
  }

  // why a card can't be removed by plan-day, or nothing when it can
  private refuseToRemove(
    status: ReviewStatus | undefined,
    post: {
      state: string;
      parentPostId: string | null;
      childrenPost: { id: string }[];
    },
    card: string | null | undefined
  ) {
    if (!status) {
      return 'It has no card on the review board';
    }
    if (this.isCompose(card)) {
      return 'It was written in the desk';
    }
    if (!REMOVABLE_STATUSES.includes(status)) {
      return `It is ${status} on the review board`;
    }
    if (post.state !== 'DRAFT') {
      return `It is not a draft (${post.state})`;
    }
    if (post.parentPostId || post.childrenPost.length) {
      return 'It is part of a thread, only single posts can be removed here';
    }
    return undefined;
  }

  // the refusal of a post in a slot that already has a card on its channel,
  // with what the caller can do instead
  private slotTaken(
    slot: string,
    plannedSlot: Date,
    card: {
      postId: string;
      status: string;
      card: string | null;
      post: {
        state: string;
        parentPostId: string | null;
        childrenPost: { id: string }[];
      };
    },
    postId?: string
  ) {
    const status = card.status as ReviewStatus;
    const taken = `The slot ${slot} is ${this.describeSlot(
      plannedSlot
    )}, which already has the card ${card.postId} (${status}) on this channel`;
    if (postId) {
      return `${taken}: choose another slot for ${postId}`;
    }
    if (this.isCompose(card.card)) {
      return `${taken}, which was written in the desk and stays on the board`;
    }
    if (!this.refuseToRemove(status, card.post, card.card)) {
      return `${taken}: pass postId ${card.postId} to update that card, or replaceDay to replace the day`;
    }
    if (REPLANNABLE_STATUSES.includes(status)) {
      return `${taken}: pass postId ${card.postId} to update that card`;
    }
    return `${taken}, which stays on the board`;
  }

  // why a card can't be scheduled, or nothing when it can
  private refuseToSchedule(
    status: ReviewStatus,
    post: {
      state: string;
      content: string;
      parentPostId: string | null;
      childrenPost: { id: string }[];
    },
    plannedSlot: Date
  ) {
    if (!SCHEDULABLE_STATUSES.includes(status)) {
      return `It is ${status} on the review board`;
    }
    if (post.state !== 'DRAFT') {
      return `It is not a draft (${post.state})`;
    }
    if (post.parentPostId || post.childrenPost.length) {
      return 'It is part of a thread, only single posts can be approved here';
    }
    const [link] = findLinks(post.content);
    if (link) {
      return `It has the link ${link}, remove it first`;
    }
    const slot = dayjs(plannedSlot);
    if (slot.isBefore(dayjs())) {
      return 'Its slot has passed';
    }
    if (slot.isBefore(dayjs().add(SCHEDULE_MIN_MINUTES, 'minute'))) {
      return `Its slot is less than ${SCHEDULE_MIN_MINUTES} minutes from now`;
    }
    if (slot.isAfter(dayjs().add(SCHEDULE_MAX_DAYS, 'day'))) {
      return `Its slot is more than ${SCHEDULE_MAX_DAYS} days ahead`;
    }
    return undefined;
  }

  // Moves the card to another slot on the same day: the draft post's date
  // goes through PostsService.changeDate, the same path as a drag on the
  // calendar, with action 'update' so nothing is queued or published, and the
  // review's planned slot follows it. The review status doesn't change.
  async moveSlot(orgId: string, postId: string, body: MoveReviewSlotDto) {
    const tz = this.timezone(body.timezone);
    // a slot that can't be read or has passed is refused like plan-day's,
    // with a 422 that shows it in ET
    let plannedSlot: Date;
    try {
      plannedSlot = this.toUtc(body.slot, tz);
    } catch (err) {
      throw new UnprocessableEntityException(this.inputErrors(err).join(', '));
    }

    const review = await this._reviewsRepository.getReviewForSlot(
      orgId,
      postId
    );
    if (!review) {
      throw new NotFoundException(`Post ${postId} has no review`);
    }
    if (this.isReply(review.card)) {
      throw new BadRequestException(
        `Post ${postId} is a reply card, it has no slot to move`
      );
    }
    if (this.isCompose(review.card)) {
      throw new BadRequestException(
        `Post ${postId} was written in the desk, move it there`
      );
    }
    if (
      review.post.state !== 'DRAFT' ||
      review.post.parentPostId ||
      review.post.childrenPost.length
    ) {
      throw new BadRequestException(
        `Post ${postId} is not a single draft, move it on the calendar`
      );
    }

    if (dayjs(plannedSlot).isBefore(dayjs())) {
      throw new UnprocessableEntityException(
        `The slot ${body.slot} is ${this.describeSlot(
          plannedSlot
        )}, which has passed`
      );
    }
    const day = (date: Date) => dayjs(date).tz(tz).format('YYYY-MM-DD');
    if (day(plannedSlot) !== day(review.plannedSlot)) {
      throw new BadRequestException(
        `Post ${postId} can only move to another slot on ${day(
          review.plannedSlot
        )}`
      );
    }

    await this._postsService.changeDate(
      orgId,
      postId,
      plannedSlot.toISOString(),
      'update'
    );

    return this._reviewsRepository.updatePlannedSlot(
      orgId,
      postId,
      plannedSlot
    );
  }

  // Public metrics are pushed in by the caller; nothing here calls a
  // provider's API. Each snapshot joins the post's history (in UTC; a second
  // snapshot with the same capturedAt replaces the first), and the newest one
  // becomes its latest stats. The whole request is checked first: a metric
  // name outside STATS_METRICS is refused with a 422 listing every problem,
  // and nothing is stored. A published post with no card (published before
  // the board, or outside it) gets one first, see backfillReviews; any other
  // id without a card is listed in notFound.
  async ingestStats(orgId: string, body: IngestStatsDto) {
    const errors = body.stats.flatMap((item, index) =>
      this.refuseMetrics(item.metrics).map((message) => ({
        index,
        postId: item.postId,
        message,
      }))
    );
    if (errors.length) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'Unprocessable Entity',
        message: errors.map(
          ({ index, message }) => `stats[${index}]: ${message}`
        ),
        errors,
      });
    }

    const postIds = [...new Set(body.stats.map((s) => s.postId))];
    const backfilled = await this.backfillReviews(orgId, postIds);
    const reviews = await this._reviewsRepository.getReviewsStats(
      orgId,
      postIds
    );

    // the other posts the taking-off rule compares each post with, with the
    // stats they had before this request
    const published = reviews.map((r) => r.post.publishDate.getTime());
    const baseline = reviews.length
      ? await this._reviewsRepository.getStatsBaseline(
          orgId,
          new Date(
            Math.min(...published) - TAKING_OFF_BASELINE_DAYS * 24 * HOUR
          ),
          new Date(Math.max(...published))
        )
      : [];

    const posts: Array<{ postId: string } & Record<string, unknown>> = [];
    for (const review of reviews) {
      const entries: StatsEntry[] = body.stats
        .filter((s) => s.postId === review.postId)
        .map((s) => ({
          capturedAt: dayjs(s.capturedAt || undefined)
            .utc()
            .toISOString(),
          metrics: s.metrics,
        }));

      const history = this.keepHistory(
        [...this.parse<StatsEntry[]>(review.statsHistory, []), ...entries],
        review.post.publishDate
      );
      const latest = history[history.length - 1];
      const takingOff =
        review.takingOff ||
        this.isTakingOff(
          review.postId,
          review.post.publishDate,
          latest,
          baseline
        );

      await this._reviewsRepository.updateStats(
        orgId,
        review.postId,
        JSON.stringify(latest.metrics),
        JSON.stringify(history),
        new Date(latest.capturedAt),
        takingOff
      );
      posts.push({
        postId: review.postId,
        state: review.post.state,
        publishDate: review.post.publishDate,
        ...this.release(review.post),
        takingOff,
        ...this.stats(
          latest.metrics,
          new Date(latest.capturedAt),
          history,
          review.post.publishDate
        ),
      });
    }

    const updated = posts.map((p) => p.postId);
    return {
      updated,
      // the posts of updated that got their card in this request
      backfilled,
      notFound: postIds.filter((id) => !updated.includes(id)),
      posts,
    };
  }

  // Gives each published post of postIds that has no card a card, so its
  // stats are stored and shown on the board like a planned post's: status
  // scheduled, its published text as variant A and original text, planned at
  // its publish date (so it is on that ET day). The post itself is not
  // written. Drafts, queued posts, thread replies and deleted posts get no
  // card.
  private async backfillReviews(orgId: string, postIds: string[]) {
    const posts = await this._reviewsRepository.getPublishedPostsWithoutReview(
      orgId,
      postIds
    );
    const card: ReviewCard = { backfilled: true };
    for (const post of posts) {
      const text = this.plainText(post.content);
      await this._reviewsRepository.createBackfilledReview(orgId, post.id, {
        variants: JSON.stringify({ A: text }),
        originalText: text,
        plannedSlot: post.publishDate,
        card: JSON.stringify(card),
      });
    }
    return posts.map((post) => post.id);
  }

  // a post's HTML as the plain text a card keeps, like plan-day sends it
  private plainText(content: string) {
    return stripHtmlValidation(
      'normal',
      content.replace(/<br\s*\/?>/gi, '\n'),
      false,
      true
    ).trim();
  }

  // why a snapshot's metric names can't be stored, nothing when they can
  private refuseMetrics(metrics: Record<string, number>) {
    const problems: string[] = [];
    for (const name of Object.keys(metrics || {})) {
      const canonical = STATS_METRIC_ALIASES[name];
      if (canonical) {
        problems.push(`${name} is not a metric name, send it as ${canonical}`);
      } else if (!STATS_METRICS.includes(name)) {
        problems.push(
          `${name} is not a metric name, use one of ${STATS_METRICS.join(', ')}`
        );
      }
    }
    return problems;
  }

  // A post's history, oldest first: one snapshot per capturedAt (the one sent
  // last wins), the newest STATS_HISTORY_LIMIT of them, and each window's
  // snapshot, so the 1h and 24h windows outlast frequent ingests.
  private keepHistory(all: StatsEntry[], publishDate: Date) {
    const byTime = new Map(all.map((entry) => [entry.capturedAt, entry]));
    const sorted = [...byTime.values()].sort((a, b) =>
      a.capturedAt.localeCompare(b.capturedAt)
    );
    const windows = new Set(
      Object.values(this.statsWindows(sorted, publishDate))
        .filter((entry): entry is StatsEntry => !!entry)
        .map((entry) => entry.capturedAt)
    );
    const newest = new Set(
      sorted.slice(-STATS_HISTORY_LIMIT).map((entry) => entry.capturedAt)
    );
    return sorted.filter(
      (entry) => windows.has(entry.capturedAt) || newest.has(entry.capturedAt)
    );
  }

  // A card's stats as the review routes return them: the latest snapshot,
  // the 1h, 24h and 7d windows and the whole history. Times are stored in
  // UTC; each one also comes as capturedAtET, shown in DISPLAY_TIMEZONE.
  private stats(
    latestStats: Record<string, number> | null,
    statsUpdatedAt: Date | null,
    history: StatsEntry[],
    publishDate: Date
  ) {
    const shown = (entry: StatsEntry | null) =>
      entry && {
        capturedAt: entry.capturedAt,
        capturedAtET: this.describeSlot(new Date(entry.capturedAt)),
        metrics: entry.metrics,
      };
    return {
      latestStats,
      statsUpdatedAt,
      statsUpdatedAtET: statsUpdatedAt
        ? this.describeSlot(statsUpdatedAt)
        : null,
      statsWindows: Object.fromEntries(
        Object.entries(this.statsWindows(history, publishDate)).map(
          ([window, entry]) => [window, shown(entry)]
        )
      ),
      statsHistory: history.map(shown),
    };
  }

  // When each window's stats are due and whether they are overdue, null for
  // a post that isn't published. A backfilled card has none either: no wake
  // was started for it.
  private statsDue(
    post: Parameters<PostsService['reviewStatsDue']>[0],
    statsUpdatedAt: Date | null
  ) {
    const due = this._postsService.reviewStatsDue(post, statsUpdatedAt);
    return (
      due &&
      Object.fromEntries(
        due.map(({ window, dueAt, overdue }) => [
          window,
          { dueAt, dueAtET: this.describeSlot(dueAt), overdue },
        ])
      )
    );
  }

  // Where a post was released: its URL and the provider's post id (on X,
  // the status id), once it is published. A draft, a queued post or one that
  // failed has neither, and neither does a release still being resolved.
  private release(post: {
    state: string;
    releaseURL: string | null;
    releaseId: string | null;
  }) {
    const published =
      post.state === 'PUBLISHED' &&
      !!post.releaseId &&
      post.releaseId !== 'missing';
    return {
      releaseURL: (published && post.releaseURL) || null,
      releaseId: published ? post.releaseId : null,
    };
  }

  // the taking-off rule, see TAKING_OFF_* above
  private isTakingOff(
    postId: string,
    publishDate: Date,
    latest: StatsEntry,
    baseline: {
      postId: string;
      plannedSlot: Date;
      latestStats: string | null;
    }[]
  ) {
    const impressions = this.metric(latest.metrics, 'impressions');
    const age = new Date(latest.capturedAt).getTime() - publishDate.getTime();
    if (
      impressions === null ||
      impressions < TAKING_OFF_MIN_IMPRESSIONS ||
      age < 0 ||
      age > TAKING_OFF_WITHIN
    ) {
      return false;
    }

    const since = publishDate.getTime() - TAKING_OFF_BASELINE_DAYS * 24 * HOUR;
    const others = baseline
      .filter(
        (r) =>
          r.postId !== postId &&
          r.plannedSlot.getTime() >= since &&
          r.plannedSlot.getTime() < publishDate.getTime()
      )
      .map((r) => this.metric(this.parse(r.latestStats, null), 'impressions'))
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b);
    if (others.length < TAKING_OFF_MIN_BASELINE) {
      return false;
    }

    const middle = Math.floor(others.length / 2);
    const median =
      others.length % 2
        ? others[middle]
        : (others[middle - 1] + others[middle]) / 2;
    return impressions >= TAKING_OFF_RATIO * median;
  }

  // the snapshot of each window after the post was published, or null
  private statsWindows(
    history: StatsEntry[],
    publishDate: Date
  ): Record<string, StatsEntry | null> {
    const published = publishDate.getTime();
    return Object.fromEntries(
      REVIEW_STATS_WINDOWS.map(({ window, after }) => {
        const entry = history.find((e) => {
          const age = new Date(e.capturedAt).getTime() - published;
          return age >= after && age < after * 1.5;
        });
        return [window, entry || null];
      })
    );
  }

  // a metric as ingested, or null when it wasn't sent
  private metric(metrics: Record<string, number> | null, name: string) {
    const value = metrics?.[name];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  // the engagement metrics that were sent, added up, or null if none was
  private engagements(metrics: Record<string, number> | null) {
    const values = ENGAGEMENT_METRICS.map((name) =>
      this.metric(metrics, name)
    ).filter((value): value is number => value !== null);
    return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  }

  // the card fields a post was planned with as JSON, null when it has none
  private toCard(item: PlanDayPostDto) {
    const card: ReviewCard = {
      ...(item.format ? { format: item.format } : {}),
      ...(item.notes ? { notes: item.notes } : {}),
      ...(item.source ? { source: item.source } : {}),
    };
    return Object.keys(card).length ? JSON.stringify(card) : null;
  }

  private fromCard(value: string | null) {
    const card = this.parse<ReviewCard>(value, {});
    return {
      format: card.format ?? null,
      notes: card.notes ?? null,
      source: card.source ?? null,
      backfilled: !!card.backfilled,
      // compose for a post written in the desk, null for any other card
      origin: card.origin ?? null,
    };
  }

  // a post card as review reads return it
  private postCard({ post, statsHistory, card, ...review }: ReviewRow) {
    return {
      ...review,
      variants: this.parse<Record<string, string>>(review.variants, {}),
      flags: this.parse(review.flags, []),
      ...this.fromCard(card),
      settings: this.providerSettings(post.settings),
      ...this.stats(
        this.parse(review.latestStats, null),
        review.statsUpdatedAt,
        this.parse<StatsEntry[]>(statsHistory, []),
        post.publishDate
      ),
      statsDue: this.fromCard(card).backfilled
        ? null
        : this.statsDue(post, review.statsUpdatedAt),
      integrationId: post.integrationId,
      state: post.state,
      publishDate: post.publishDate,
      ...this.release(post),
    };
  }

  // a reply card as review reads return it: no hooks, no slot
  private replyCard({
    post,
    statsHistory,
    card,
    variants,
    selectedVariant,
    flags,
    rewriteNote,
    ...review
  }: ReviewRow) {
    return {
      ...review,
      // already_replied once another reply to its post was sent
      flags: this.parse(flags, []),
      ...this.fromReplyCard(card),
      // only post cards are written in the desk
      origin: null as ReviewCard['origin'] | null,
      ...this.stats(
        this.parse(review.latestStats, null),
        review.statsUpdatedAt,
        this.parse<StatsEntry[]>(statsHistory, []),
        post.publishDate
      ),
      statsDue: this.statsDue(post, review.statsUpdatedAt),
      integrationId: post.integrationId,
      state: post.state,
      publishDate: post.publishDate,
      ...this.release(post),
    };
  }

  // what a range read adds to a card: its board day, its times in ET and
  // where its post is on the way out
  private rangeFields(review: ReviewRow) {
    return {
      boardDate: this.boardDate(review.plannedSlot),
      plannedSlotET: this.describeSlot(review.plannedSlot),
      publishDateET: this.describeSlot(review.post.publishDate),
      publishStatus: PUBLISH_STATUSES[review.post.state],
    };
  }

  // the last card of a range page, so the next page starts after it
  private toRangeCursor(review: {
    plannedSlot: Date;
    createdAt: Date;
    postId: string;
  }) {
    return Buffer.from(
      JSON.stringify([
        review.plannedSlot.toISOString(),
        review.createdAt.toISOString(),
        review.postId,
      ])
    ).toString('base64url');
  }

  private fromRangeCursor(cursor: string) {
    const value = this.parse<unknown>(
      Buffer.from(cursor, 'base64url').toString(),
      null
    );
    if (
      Array.isArray(value) &&
      value.length === 3 &&
      value.every((part) => typeof part === 'string')
    ) {
      const [plannedSlot, createdAt, postId] = value as string[];
      if (dayjs(plannedSlot).isValid() && dayjs(createdAt).isValid()) {
        return {
          plannedSlot: new Date(plannedSlot),
          createdAt: new Date(createdAt),
          postId,
        };
      }
    }
    throw new UnprocessableEntityException(
      'Invalid cursor, pass the nextCursor of the previous page'
    );
  }

  // a reply suggestion's card, planned by plan-replies
  private isReply(value: string | null | undefined) {
    return this.parse<{ kind?: string }>(value ?? null, {}).kind === 'reply';
  }

  // the card of a post written in the desk, see saveComposeCard
  private isCompose(value: string | null | undefined) {
    return this.parse<ReviewCard>(value ?? null, {}).origin === 'compose';
  }

  private toReplyCard(item: PlanReplyDto) {
    const card: ReplyCard = {
      kind: 'reply',
      plannedText: item.text,
      targetPostId: item.targetPostId,
      targetUrl: item.targetUrl,
      targetText: item.targetText,
      authorHandle: item.authorHandle.replace(/^@/, ''),
      ...(item.authorFollowers !== undefined
        ? { authorFollowers: item.authorFollowers }
        : {}),
      whyReply: item.whyReply,
    };
    return JSON.stringify(card);
  }

  private fromReplyCard(value: string | null) {
    const card = this.parse<Partial<ReplyCard>>(value, {});
    return {
      kind: 'reply' as const,
      plannedText: card.plannedText ?? null,
      targetPostId: card.targetPostId ?? null,
      targetUrl: card.targetUrl ?? null,
      targetText: card.targetText ?? null,
      authorHandle: card.authorHandle ?? null,
      authorFollowers: card.authorFollowers ?? null,
      whyReply: card.whyReply ?? null,
    };
  }

  // the post's provider settings as plan-day stored them, every key kept but
  // __type, which Postiz adds itself
  private providerSettings(value: string | null) {
    const { __type, ...settings } = this.parse<Record<string, unknown>>(
      value,
      {}
    );
    return settings;
  }

  // the board's day of a slot: the board shows days in ET
  private boardDate(slot: Date) {
    return dayjs(slot).tz(DISPLAY_TIMEZONE).format('YYYY-MM-DD');
  }

  // the /review board on a day in ET, opened with a Postiz session
  private boardUrl(date: string) {
    return `${process.env.FRONTEND_URL}/review?date=${date}`;
  }

  private timezone(tz?: string) {
    const name = tz || DEFAULT_TIMEZONE;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: name });
      return name;
    } catch (err) {
      throw new BadRequestException(`Unknown timezone ${name}`);
    }
  }

  // a slot with an offset (or Z) is taken as is, one without is read in tz
  private toUtc(slot: string, tz: string) {
    // an ISO 8601 date and time; dayjs alone reads "tomorrow at 9" as 2001,
    // and the timezone plugin throws on a slot it can't read
    if (
      !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(slot) ||
      !dayjs(slot).isValid()
    ) {
      throw new BadRequestException(`Invalid slot ${slot}`);
    }
    const parsed = this.hasOffset(slot) ? dayjs.utc(slot) : dayjs.tz(slot, tz);
    if (!parsed.isValid()) {
      throw new BadRequestException(`Invalid slot ${slot}`);
    }
    return parsed.utc().toDate();
  }

  private hasOffset(slot: string) {
    return /([zZ]|[+-]\d{2}:?\d{2})$/.test(slot);
  }

  // e.g. "Fri Dec 4, 2026 9:00 AM ET (14:00 UTC)"
  private describeSlot(slot: Date) {
    return `${dayjs(slot)
      .tz(DISPLAY_TIMEZONE)
      .format('ddd MMM D, YYYY h:mm A')} ET (${dayjs(slot)
      .utc()
      .format('HH:mm')} UTC)`;
  }

  // the messages of a refusal for bad input (a 4xx), so they can be listed
  // with the others; a server failure is rethrown as it is
  private inputErrors(err: unknown): string[] {
    if (!(err instanceof HttpException) || err.getStatus() >= 500) {
      throw err;
    }
    const response = err.getResponse();
    const message =
      typeof response === 'string'
        ? response
        : (response as { message?: string | string[] }).message;
    return ([] as string[]).concat(message || err.message);
  }

  private parse<T>(value: string | null, fallback: T): T {
    if (!value) {
      return fallback;
    }
    try {
      return JSON.parse(value);
    } catch (err) {
      return fallback;
    }
  }
}
