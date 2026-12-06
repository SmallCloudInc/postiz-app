'use client';

import { useCallback } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { readError, useLoad } from '@gitroom/frontend/components/desk/write/desk.write.data';
import { DESK_TIMEZONE } from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import { addDays } from '@gitroom/frontend/components/desk/queue/desk.queue.list';

// What Weekly reads: the /weekly-reviews routes (SMA-75, SMA-88), one SWR
// hook each, and Social's free-form payload read into sections.

// the figures he typed in, as of a date; one a week
export interface VerifiedSnapshot {
  weekStart: string;
  verifiedImpressions: number | null;
  verifiedFollowers: number | null;
  verifiedAsOf: string;
}

export interface WeeklyOverview {
  latestReview: string | null;
  verifiedSnapshots: VerifiedSnapshot[];
}

export interface WeeklyReviewView {
  weekStart: string;
  payload: Record<string, unknown> | null;
}

export const useWeeklyOverview = () => {
  const load = useLoad();
  return useSWR<WeeklyOverview>('/weekly-reviews', load, {
    revalidateOnFocus: false,
  });
};

// a week's review; null when the week has none yet (the API's 404)
export const useWeeklyReview = (week: string | null) => {
  const fetch = useFetch();
  const load = useCallback(
    async (path: string) => {
      const res = await fetch(path);
      if (res.status === 404) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await readError(res));
      }
      return res.json();
    },
    [fetch]
  );
  return useSWR<WeeklyReviewView | null>(
    week ? `/weekly-reviews/${week}` : null,
    load,
    { revalidateOnFocus: false }
  );
};

// reloads the overview and the open week after the verified box saves
export const useWeeklyRefresh = () => {
  const { mutate } = useSWRConfig();
  return useCallback(
    () =>
      mutate(
        (key) => typeof key === 'string' && key.startsWith('/weekly-reviews')
      ),
    [mutate]
  );
};

// the Monday of a day's week; null when it isn't a date
export const mondayOf = (date: string | null) => {
  const at = new Date(`${date}T00:00:00Z`);
  if (
    !date ||
    isNaN(at.getTime()) ||
    at.toISOString().slice(0, 10) !== date
  ) {
    return null;
  }
  return addDays(date, -((at.getUTCDay() + 6) % 7));
};

// "Dec 6", from an ET day
export const formatDate = (date: string) =>
  new Date(`${date}T17:00:00Z`).toLocaleDateString('en-US', {
    timeZone: DESK_TIMEZONE,
    month: 'short',
    day: 'numeric',
  });

export const formatNumber = (value: number) =>
  value.toLocaleString('en-US', { maximumFractionDigits: 1 });

export interface WeeklyPost {
  key: string;
  summary: string;
  url: string | null;
  day: string | null;
  slot: string | null;
  topic: string | null;
  type: string | null;
  hookShape: string | null;
  length: string | null;
  media: string | null;
  trend: string | null;
  impressions: number | null;
  multiple: number | null;
  weightedScore: number | null;
  note: string | null;
}

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Fields)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const num = (value: unknown) =>
  typeof value === 'number' && isFinite(value) ? value : null;
// a table cell: text, a count, a yes/no flag or a list of words
const text = (value: unknown): string | null =>
  typeof value === 'string'
    ? value.trim() || null
    : typeof value === 'number'
    ? formatNumber(value)
    : typeof value === 'boolean'
    ? value
      ? 'Yes'
      : 'No'
    : Array.isArray(value)
    ? value.map(text).filter(Boolean).join(', ') || null
    : null;
// a list whose items are text, or objects with the text under `name` and a
// second line under `more`
const lines = (value: unknown, name: string, more: string, max: number) =>
  list(value)
    .map((item) => ({
      text: text(item) || text(fields(item)[name]),
      more: text(fields(item)[more]),
    }))
    .filter((item): item is { text: string; more: string | null } => !!item.text)
    .slice(0, max);

// A post's link on X: its own x.com link, else one made from its tweet id,
// so a post made in the X app, with no Postiz post behind it, links too.
const tweetUrl = (post: Fields) => {
  if (
    typeof post.url === 'string' &&
    /^https:\/\/(www\.)?(x|twitter)\.com\//.test(post.url)
  ) {
    return post.url;
  }
  return typeof post.id === 'string' && /^\d+$/.test(post.id)
    ? `https://x.com/i/status/${post.id}`
    : null;
};

const readPost = (value: unknown, index: number, median: number | null): WeeklyPost => {
  const post = fields(value);
  const impressions = num(post.publicImpressions);
  const created =
    typeof post.createdAt === 'string' ? new Date(post.createdAt) : null;
  return {
    key: `${text(post.id) || 'post'}-${index}`,
    summary: text(post.summary) || text(post.topic) || text(post.id) || '–',
    url: tweetUrl(post),
    day:
      created && !isNaN(created.getTime())
        ? created.toLocaleDateString('en-US', {
            timeZone: DESK_TIMEZONE,
            weekday: 'short',
          })
        : null,
    slot: text(post.slotET)?.replace(/ ET$/, '') || null,
    topic: text(post.topic),
    // build_log reads as "build log"
    type: (text(post.type) || text(post.kind))?.replace(/_/g, ' ') || null,
    hookShape: text(post.hookShape),
    length: text(post.length),
    media: text(post.media),
    trend: text(post.trend),
    impressions,
    multiple:
      num(post.medianMultiple) ??
      (median && impressions !== null ? impressions / median : null),
    weightedScore: num(post.weightedScore),
    note: text(post.reason) || text(post.note),
  };
};

// Social's payload as the page's sections. The payload is free-form: a
// section that is missing, or isn't the shape SMALLCLOUD.md names, comes back
// empty and the page hides it.
export const readWeekly = (payload: Record<string, unknown> | null) => {
  const p = fields(payload);
  const totals = fields(p.totals);
  const median = num(p.medianImpressions30d);
  const raw = list(p.posts);
  // top and bottom name a post by its id and add the reason; with neither,
  // the one best and worst post
  const ranked = (value: unknown, single: unknown) =>
    (list(value).length ? list(value) : single ? [single] : [])
      .slice(0, 3)
      .map((item, i) => {
        const own = fields(item);
        const post = raw.find((r) => !!own.id && fields(r).id === own.id);
        return readPost({ ...fields(post), reason: null, note: null, ...own }, i, median);
      })
      .filter((post) => post.summary !== '–');
  return {
    postCount: num(totals.originalAndQuotePosts),
    impressions: num(totals.publicImpressions),
    average: num(totals.averagePublicImpressions),
    median,
    posts: raw
      .filter((post) => Object.keys(fields(post)).length)
      .map((post, i) => readPost(post, i, median)),
    top: ranked(p.top, p.bestPost),
    bottom: ranked(p.bottom, p.worstPost),
    patterns: lines(p.patterns, 'pattern', 'evidence', 10),
    hookIdeas: lines(p.hookIdeas, 'hook', 'why', 5),
    proposedChanges: lines(p.proposedChanges, 'change', 'why', 3),
    lastWeekChanges: lines(p.lastWeekChanges, 'change', 'result', 3),
    learnings: lines(p.learnings, 'title', 'status', 20),
    replies: text(p.repliesLine),
    capturedAt: text(p.capturedAtET),
    notes: [text(p.impressionsNote), text(p.scope), text(p.source)].filter(
      (note): note is string => !!note
    ),
  };
};

export type WeeklySections = ReturnType<typeof readWeekly>;
