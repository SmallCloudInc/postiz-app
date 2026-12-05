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
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { PlanDayDto } from '@gitroom/nestjs-libraries/dtos/reviews/plan.day.dto';
import {
  GetReviewDto,
  ReviewStatus,
} from '@gitroom/nestjs-libraries/dtos/reviews/get.review.dto';
import { IngestStatsDto } from '@gitroom/nestjs-libraries/dtos/reviews/ingest.stats.dto';
import { CreatePostDto } from '@gitroom/nestjs-libraries/dtos/posts/create.post.dto';
import { SelectVariantDto } from '@gitroom/nestjs-libraries/dtos/reviews/select.variant.dto';
import { ApproveDayDto } from '@gitroom/nestjs-libraries/dtos/reviews/approve.day.dto';
import { MoveReviewSlotDto } from '@gitroom/nestjs-libraries/dtos/reviews/move.review.slot.dto';
import { findLinks } from '@gitroom/helpers/utils/strip.links';
import { stripHtmlValidation } from '@gitroom/helpers/utils/strip.html.validation';

dayjs.extend(utc);
dayjs.extend(timezone);

const DEFAULT_TIMEZONE = 'America/New_York';
// slots are stored in UTC; a refusal shows them in Eastern time
const DISPLAY_TIMEZONE = 'America/Toronto';
const STATS_HISTORY_LIMIT = 48;
// a post approved, edited or scheduled on the board is not overwritten by a
// new plan; only these can be planned again
const REPLANNABLE_STATUSES: ReviewStatus[] = ['planned', 'flagged', 'revising'];
// approving the day schedules these; flagged and revising cards stay drafts
const SCHEDULABLE_STATUSES: ReviewStatus[] = ['planned', 'edited', 'approved'];
// the same window as postiz-drafts.schedule
const SCHEDULE_MIN_MINUTES = 2;
const SCHEDULE_MAX_DAYS = 92;

type StatsEntry = { capturedAt: string; metrics: Record<string, number> };
// one problem in a plan-day request; index is the post's place in posts, or
// null for the request itself (the timezone)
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
  // keep their id. The whole request is checked before anything is written:
  // when any post fails a check, nothing is planned and the 422 lists every
  // problem of every post, not only the first one.
  async planDay(orgId: string, body: PlanDayDto) {
    const errors: PlanDayError[] = [];
    const refuse = (index: number | null, messages: string[]) => {
      const item = index === null ? undefined : body.posts[index];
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

    const ids = body.posts.map((p) => p.postId).filter(Boolean) as string[];
    const existing = ids.length
      ? await this._reviewsRepository.getPostsToPlan(orgId, ids)
      : [];

    const planned = await Promise.all(
      body.posts.map(async (item, index) => {
        const problems: string[] = [];
        const selectedVariant = item.selectedVariant || 'A';
        const content = item.variants[selectedVariant];
        const existingPost = existing.find((p) => p.id === item.postId);

        if (item.postId) {
          const first = body.posts.findIndex((p) => p.postId === item.postId);
          if (first !== index) {
            problems.push(`Post ${item.postId} is also at posts[${first}]`);
          }
          const reason = this.refuseToPlan(item.postId, existingPost);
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
          variants: JSON.stringify({
            A: item.variants.A,
            ...(item.variants.B ? { B: item.variants.B } : {}),
            ...(item.variants.C ? { C: item.variants.C } : {}),
          }),
        };
      })
    );

    if (errors.length) {
      errors.sort((a, b) => (a.index ?? -1) - (b.index ?? -1));
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'Unprocessable Entity',
        message: errors.map(({ index, message }) =>
          index === null ? message : `posts[${index}]: ${message}`
        ),
        errors,
      });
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
        }
      );

      result.push({ ...review, integrationId: created.integration });
    }

    return { posts: result };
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
      posts: reviews.map(({ post, ...review }) => ({
        ...review,
        variants: this.parse(review.variants, {}),
        flags: this.parse(review.flags, []),
        latestStats: this.parse(review.latestStats, null),
        integrationId: post.integrationId,
        state: post.state,
        publishDate: post.publishDate,
        releaseURL: post.releaseURL,
      })),
    };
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

    // the editor saves HTML, the review keeps plain text like plan-day sends
    const text = stripHtmlValidation(
      'normal',
      review.post.content.replace(/<br\s*\/?>/gi, '\n'),
      false,
      true
    ).trim();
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
    const moved =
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

    const reviews = await this._reviewsRepository.getReviewsToSchedule(
      orgId,
      from.toDate(),
      from.add(1, 'day').toDate()
    );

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

      const reason = this.refuseToSchedule(status, post, review.plannedSlot);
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

  // why an existing post can't be planned again, or nothing when it can
  private refuseToPlan(
    postId: string,
    post?: {
      state: string;
      deletedAt: Date | null;
      parentPostId: string | null;
      review: { status: string } | null;
    }
  ) {
    if (!post || post.deletedAt) {
      return `Post ${postId} not found`;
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
  // provider's API.
  async ingestStats(orgId: string, body: IngestStatsDto) {
    const postIds = [...new Set(body.stats.map((s) => s.postId))];
    const reviews = await this._reviewsRepository.getReviewsStats(
      orgId,
      postIds
    );

    const updated: string[] = [];
    for (const review of reviews) {
      const entries: StatsEntry[] = body.stats
        .filter((s) => s.postId === review.postId)
        .map((s) => ({
          capturedAt: dayjs(s.capturedAt || undefined)
            .utc()
            .toISOString(),
          metrics: s.metrics,
        }));

      const history = [
        ...this.parse<StatsEntry[]>(review.statsHistory, []),
        ...entries,
      ]
        .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt))
        .slice(-STATS_HISTORY_LIMIT);
      const latest = history[history.length - 1];

      await this._reviewsRepository.updateStats(
        orgId,
        review.postId,
        JSON.stringify(latest.metrics),
        JSON.stringify(history),
        new Date(latest.capturedAt)
      );
      updated.push(review.postId);
    }

    return {
      updated,
      notFound: postIds.filter((id) => !updated.includes(id)),
    };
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
