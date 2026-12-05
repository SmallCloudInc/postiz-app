import {
  BadRequestException,
  Injectable,
  NotFoundException,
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
import { EditReviewTextDto } from '@gitroom/nestjs-libraries/dtos/reviews/edit.review.text.dto';
import { MoveReviewSlotDto } from '@gitroom/nestjs-libraries/dtos/reviews/move.review.slot.dto';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { findLinks } from '@gitroom/helpers/utils/strip.links';

dayjs.extend(utc);
dayjs.extend(timezone);

const DEFAULT_TIMEZONE = 'America/New_York';
const STATS_HISTORY_LIMIT = 48;
// a post approved, edited or scheduled on the board is not overwritten by a
// new plan; only these can be planned again
const REPLANNABLE_STATUSES: ReviewStatus[] = ['planned', 'flagged', 'revising'];
// the text can still be edited (again) until the post is approved or scheduled
const EDITABLE_STATUSES: ReviewStatus[] = [...REPLANNABLE_STATUSES, 'edited'];

type StatsEntry = { capturedAt: string; metrics: Record<string, number> };

@Injectable()
export class ReviewsService {
  constructor(
    private _reviewsRepository: ReviewsRepository,
    private _postsService: PostsService,
    private _integrationManager: IntegrationManager
  ) {}

  // Plans a day of posts in one request: each one is saved as a draft post
  // (never queued or scheduled) with its review row. Posts sent with a postId
  // keep their id.
  async planDay(orgId: string, body: PlanDayDto) {
    const tz = this.timezone(body.timezone);

    const ids = body.posts.map((p) => p.postId).filter(Boolean) as string[];
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('A postId appears more than once');
    }

    const existing = ids.length
      ? await this._reviewsRepository.getPostsToPlan(orgId, ids)
      : [];

    for (const id of ids) {
      const post = existing.find((p) => p.id === id);
      if (!post || post.deletedAt) {
        throw new NotFoundException(`Post ${id} not found`);
      }
      if (post.parentPostId) {
        throw new BadRequestException(
          `Post ${id} is part of a thread, only single posts can be planned`
        );
      }
      if (post.state !== 'DRAFT') {
        throw new BadRequestException(
          `Post ${id} is not a draft (${post.state}), only drafts can be planned again`
        );
      }
      const status = post.review?.status as ReviewStatus | undefined;
      if (status && !REPLANNABLE_STATUSES.includes(status)) {
        throw new BadRequestException(
          `Post ${id} is ${status} on the review board and can't be planned again`
        );
      }
    }

    // validate and map everything before writing anything
    const planned = await Promise.all(
      body.posts.map(async (item) => {
        const selectedVariant = item.selectedVariant || 'A';
        const content = item.variants[selectedVariant];
        if (!content) {
          throw new BadRequestException(
            `Variant ${selectedVariant} is selected but empty`
          );
        }

        const plannedSlot = this.toUtc(item.slot, tz);
        const group = existing.find((p) => p.id === item.postId)?.group;

        const post = await this._postsService.mapTypeToPost(
          {
            type: 'draft',
            shortLink: false,
            date: plannedSlot.toISOString(),
            tags: [],
            posts: [
              {
                integration: { id: item.integrationId },
                ...(group ? { group } : {}),
                value: [
                  {
                    ...(item.postId ? { id: item.postId } : {}),
                    content,
                    image: [],
                  },
                ],
                settings: (item.settings || {}) as any,
              },
            ],
          } as CreatePostDto,
          orgId
        );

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

    const result = [];
    for (const plan of planned) {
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

  // Edits the card's text on the board: the draft post gets the new text and
  // keeps its id, and the review keeps it as the approved text next to the
  // untouched original text. A channel that strips links (X with
  // STRIP_LINKS_FROM_X_POSTS) refuses a text with a link instead of saving it.
  async editText(orgId: string, postId: string, body: EditReviewTextDto) {
    const content = body.content.trim();
    if (!content) {
      throw new BadRequestException('The text is empty');
    }

    const review = await this._reviewsRepository.getReviewForEdit(
      orgId,
      postId
    );
    if (!review) {
      throw new NotFoundException(`Post ${postId} has no review`);
    }

    const status = review.status as ReviewStatus;
    if (!EDITABLE_STATUSES.includes(status)) {
      throw new BadRequestException(
        `Post ${postId} is ${status} on the review board, its text can't change`
      );
    }
    if (
      review.post.state !== 'DRAFT' ||
      review.post.parentPostId ||
      review.post.childrenPost.length
    ) {
      throw new BadRequestException(
        `Post ${postId} is not a single draft, edit it in the post editor`
      );
    }

    const provider = this._integrationManager.getSocialIntegration(
      review.post.integration.providerIdentifier
    );
    const [link] = provider?.stripLinks?.() ? findLinks(content) : [];
    if (link) {
      throw new BadRequestException(
        `Remove the link ${link}, ${provider.name} posts can't carry links`
      );
    }

    await this._reviewsRepository.editText(
      orgId,
      postId,
      content,
      EDITABLE_STATUSES
    );

    return { postId, status: 'edited', approvedText: content };
  }

  // Moves the card to another slot on the same day: the draft post's date
  // goes through PostsService.changeDate, the same path as a drag on the
  // calendar, with action 'update' so nothing is queued or published, and the
  // review's planned slot follows it. The review status doesn't change.
  async moveSlot(orgId: string, postId: string, body: MoveReviewSlotDto) {
    const tz = this.timezone(body.timezone);
    const plannedSlot = this.toUtc(body.slot, tz);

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
      throw new BadRequestException(`The slot ${body.slot} has passed`);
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
    // the timezone plugin throws on a slot it can't read
    if (!dayjs(slot).isValid()) {
      throw new BadRequestException(`Invalid slot ${slot}`);
    }
    const parsed = /([zZ]|[+-]\d{2}:?\d{2})$/.test(slot)
      ? dayjs.utc(slot)
      : dayjs.tz(slot, tz);
    if (!parsed.isValid()) {
      throw new BadRequestException(`Invalid slot ${slot}`);
    }
    return parsed.utc().toDate();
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
