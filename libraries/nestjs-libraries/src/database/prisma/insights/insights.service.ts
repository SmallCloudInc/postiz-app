import { Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { InsightsRepository } from '@gitroom/nestjs-libraries/database/prisma/insights/insights.repository';
import {
  ENGAGEMENT_METRICS,
  ReviewsService,
} from '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.service';
import { GrowthDeskService } from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service';
import { COMPOSE_SLOTS } from '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.service';
import { GetInsightsDto } from '@gitroom/nestjs-libraries/dtos/insights/get.insights.dto';

dayjs.extend(utc);
dayjs.extend(timezone);

const INSIGHTS_TIMEZONE = 'America/Toronto';
// a post is compared with the median of the 30 ET days ending with the range
const MEDIAN_DAYS = 30;
// the verified impressions he is working toward
const VERIFIED_GOAL = 500000;

type RangePage = Awaited<ReturnType<ReviewsService['getReviewsRange']>>;
type RangeCard = RangePage['posts'][number] | RangePage['replies'][number];
type InsightsRow = ReturnType<InsightsService['row']>;

@Injectable()
export class InsightsService {
  constructor(
    private _insightsRepository: InsightsRepository,
    private _reviewsService: ReviewsService,
    private _growthDeskService: GrowthDeskService
  ) {}

  // The Insights page (SMA-89): how the desk channel's published cards did
  // in a range of ET board days, next to the same number of days before it.
  // Every number comes from what Social ingested, read through
  // getReviewsRange, so it matches GET /public/v1/reviews/range. Read-only,
  // and no provider is called. A metric that wasn't ingested is null, never
  // zero.
  async getInsights(orgId: string, query: GetInsightsDto) {
    const channel = await this._growthDeskService.deskChannel(orgId);
    // first, as it checks the dates
    const current = await this.readRows(orgId, channel, query.from, query.to);

    const { from, to } = query;
    const days = dayjs.utc(to).diff(dayjs.utc(from), 'day') + 1;
    const previousFrom = this.shift(from, -days);
    const previousTo = this.shift(from, -1);
    const medianFrom = this.shift(to, 1 - MEDIAN_DAYS);
    const earlier = await this.readRows(
      orgId,
      channel,
      medianFrom < previousFrom ? medianFrom : previousFrom,
      previousTo
    );
    const previous = earlier.filter((row) => row.boardDate >= previousFrom);
    const recent = [...earlier, ...current].filter(
      (row) => row.boardDate >= medianFrom
    );
    const medians = {
      post: this.median(recent.filter((row) => row.kind === 'post')),
      reply: this.median(recent.filter((row) => row.kind === 'reply')),
    };

    const [threads, published, snapshots] = await Promise.all([
      this.threadSizes(
        orgId,
        channel,
        current.map((row) => row.postId)
      ),
      this._insightsRepository.getPublishDates(orgId, channel),
      this._growthDeskService.getVerifiedSnapshots(orgId, channel),
    ]);
    const originals = current.filter((row) => row.kind === 'post');
    const replies = current.filter((row) => row.kind === 'reply');

    return {
      from,
      to,
      timezone: INSIGHTS_TIMEZONE,
      previousFrom,
      previousTo,
      totals: this.totals(current),
      previousTotals: this.totals(previous),
      days: Array.from({ length: days }, (_, i) => {
        const date = this.shift(from, i);
        return {
          date,
          ...this.totals(current.filter((row) => row.boardDate === date)),
        };
      }),
      // originals and replies are each compared with their own kind
      medianDays: MEDIAN_DAYS,
      originals: { ...this.totals(originals), median: medians.post },
      replies: { ...this.totals(replies), median: medians.reply },
      bestHour: this.bestHour(originals),
      streak: this.streak(published.map((post) => post.publishDate)),
      followers: this.followers(snapshots, from, to),
      verified: this.verified(snapshots),
      slots: this.slotGrid(originals),
      posts: current.map((row) => {
        const median = medians[row.kind];
        return {
          ...row,
          threadSize: threads.get(row.postId) ?? 1,
          medianMultiple:
            row.impressions !== null && median
              ? row.impressions / median
              : null,
        };
      }),
    };
  }

  // the channel's published cards of a range, every page of it
  private async readRows(
    orgId: string,
    channel: string,
    from: string,
    to: string
  ) {
    const cards: RangeCard[] = [];
    let cursor: string | undefined;
    do {
      const page: RangePage = await this._reviewsService.getReviewsRange(
        orgId,
        { from, to, cursor }
      );
      cards.push(...page.posts, ...page.replies);
      cursor = page.nextCursor || undefined;
    } while (cursor);
    return cards
      .filter(
        (card) =>
          card.integrationId === channel && card.publishStatus === 'published'
      )
      .map((card) => this.row(card));
  }

  private row(card: RangeCard) {
    const metric = (name: string) => this.metric(card.latestStats, name);
    const impressions = metric('impressions');
    const engagements = this.sum(ENGAGEMENT_METRICS.map(metric));
    return {
      postId: card.postId,
      kind: card.kind,
      boardDate: card.boardDate,
      plannedSlot: card.plannedSlot,
      publishDate: card.publishDate,
      text: card.finalText,
      releaseURL: card.releaseURL,
      replyingTo: card.kind === 'reply' ? card.authorHandle : null,
      statsUpdatedAt: card.statsUpdatedAt,
      impressions,
      likes: metric('likes'),
      replies: metric('replies'),
      reposts: metric('reposts'),
      quotes: metric('quotes'),
      bookmarks: metric('bookmarks'),
      profileClicks: metric('profile_clicks'),
      engagements,
      engagementRate:
        impressions && engagements !== null ? engagements / impressions : null,
      // public impressions 1h, 24h and 7d after publishing
      windows: Object.entries(card.statsWindows).map(([window, entry]) => ({
        window,
        impressions: this.metric(entry?.metrics ?? null, 'impressions'),
      })),
    };
  }

  private totals(rows: InsightsRow[]) {
    return {
      published: rows.length,
      // a newest snapshot without public impressions doesn't count
      withStats: rows.filter((row) => row.impressions !== null).length,
      impressions: this.sum(rows.map((row) => row.impressions)),
      engagements: this.sum(rows.map((row) => row.engagements)),
      profileClicks: this.sum(rows.map((row) => row.profileClicks)),
    };
  }

  // The ET hour whose original posts got the most engagements on average;
  // on a tie, the hour with more posts. Null before any engagements.
  private bestHour(rows: InsightsRow[]) {
    const placed = rows.map((row) => ({
      hour: dayjs(row.publishDate).tz(INSIGHTS_TIMEZONE).hour(),
      engagements: row.engagements,
    }));
    const hours = Array.from({ length: 24 }, (_, hour) => {
      const values = placed
        .filter((post) => post.hour === hour)
        .map((post) => post.engagements)
        .filter((value): value is number => value !== null);
      return { hour, posts: values.length, engagements: this.average(values) };
    });
    const [best] = hours
      .filter((hour) => hour.engagements)
      .sort((a, b) => b.engagements! - a.engagements! || b.posts - a.posts);
    return best ? { ...best, hours } : null;
  }

  // Days in a row (ET) with a published post on the channel, replies
  // included. The current streak holds until a whole day passes without one.
  private streak(dates: Date[]) {
    const days = [
      ...new Set(
        dates.map((date) =>
          dayjs(date).tz(INSIGHTS_TIMEZONE).format('YYYY-MM-DD')
        )
      ),
    ].sort();
    let run = 0;
    let longest = 0;
    days.forEach((day, i) => {
      run = i && days[i - 1] === this.shift(day, -1) ? run + 1 : 1;
      longest = Math.max(longest, run);
    });
    const today = dayjs().tz(INSIGHTS_TIMEZONE).format('YYYY-MM-DD');
    const last = days[days.length - 1];
    return {
      current: last && last >= this.shift(today, -1) ? run : 0,
      longest,
    };
  }

  // X's verified followers as entered on the Weekly page: the newest
  // snapshot up to the end of the range, next to the newest one before the
  // range (null when the range has no snapshot of its own)
  private followers(
    snapshots: Awaited<ReturnType<GrowthDeskService['getVerifiedSnapshots']>>,
    from: string,
    to: string
  ) {
    const entries = snapshots
      .filter((snapshot) => snapshot.verifiedFollowers !== null)
      .map((snapshot) => ({
        date: dayjs(snapshot.verifiedAsOf)
          .tz(INSIGHTS_TIMEZONE)
          .format('YYYY-MM-DD'),
        value: snapshot.verifiedFollowers!,
      }))
      .filter((entry) => entry.date <= to);
    const latest = entries[entries.length - 1];
    const before = entries.filter((entry) => entry.date < from);
    return latest
      ? {
          value: latest.value,
          asOf: latest.date,
          previous:
            latest.date >= from
              ? before[before.length - 1]?.value ?? null
              : null,
          snapshots: entries,
        }
      : null;
  }

  // the newest verified impressions he entered, whatever the range
  private verified(
    snapshots: Awaited<ReturnType<GrowthDeskService['getVerifiedSnapshots']>>
  ) {
    const entries = snapshots.filter(
      (snapshot) => snapshot.verifiedImpressions !== null
    );
    const latest = entries[entries.length - 1];
    return {
      goal: VERIFIED_GOAL,
      impressions: latest?.verifiedImpressions ?? null,
      asOf: latest?.verifiedAsOf ?? null,
    };
  }

  // Original posts by weekday and posting slot, each in its ET day's slot
  // nearest to its planned time (a post at another time counts for the slot
  // it is closest to).
  private slotGrid(rows: InsightsRow[]) {
    const minutes = (time: string) =>
      Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    const placed = rows.map((row) => {
      const planned = dayjs(row.plannedSlot).tz(INSIGHTS_TIMEZONE);
      const at = planned.hour() * 60 + planned.minute();
      const [time] = [...this.slotTimes(planned.day())].sort(
        (a, b) => Math.abs(minutes(a) - at) - Math.abs(minutes(b) - at)
      );
      return { weekday: planned.day(), time, impressions: row.impressions };
    });
    // Monday first, as the weekly reviews
    return [1, 2, 3, 4, 5, 6, 0].flatMap((weekday) =>
      this.slotTimes(weekday).map((time) => {
        const cell = placed.filter(
          (post) => post.weekday === weekday && post.time === time
        );
        return {
          weekday,
          time,
          posts: cell.length,
          impressions: this.average(
            cell
              .map((post) => post.impressions)
              .filter((value): value is number => value !== null)
          ),
        };
      })
    );
  }

  private slotTimes(weekday: number): readonly string[] {
    return weekday === 0 || weekday === 6
      ? COMPOSE_SLOTS.weekends
      : COMPOSE_SLOTS.weekdays;
  }

  private async threadSizes(
    orgId: string,
    channel: string,
    postIds: string[]
  ) {
    const posts = await this._insightsRepository.getGroups(orgId, postIds);
    const counts = await this._insightsRepository.countThreads(
      orgId,
      channel,
      posts.map((post) => post.group)
    );
    const sizes = new Map(counts.map((c) => [c.group, c._count._all]));
    return new Map(posts.map((post) => [post.id, sizes.get(post.group) ?? 1]));
  }

  private median(rows: InsightsRow[]) {
    const values = rows
      .map((row) => row.impressions)
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    if (!values.length) {
      return null;
    }
    return values.length % 2
      ? values[middle]
      : (values[middle - 1] + values[middle]) / 2;
  }

  private average(values: number[]) {
    return values.length
      ? values.reduce((sum, value) => sum + value, 0) / values.length
      : null;
  }

  // the values that were ingested, added up, or null if none was
  private sum(values: (number | null)[]) {
    const known = values.filter((value): value is number => value !== null);
    return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
  }

  private metric(metrics: Record<string, number> | null, name: string) {
    const value = metrics?.[name];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  private shift(date: string, days: number) {
    return dayjs.utc(date).add(days, 'day').format('YYYY-MM-DD');
  }
}
