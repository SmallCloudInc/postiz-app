'use client';

import useSWR from 'swr';
import { useLoad } from '@gitroom/frontend/components/desk/write/desk.write.data';

// What GET /insights returns (InsightsService.getInsights). A metric that
// wasn't ingested is null, never zero.

export interface InsightsTotals {
  published: number;
  withStats: number;
  impressions: number | null;
  engagements: number | null;
  profileClicks: number | null;
}

export interface InsightsPost {
  postId: string;
  kind: 'post' | 'reply';
  boardDate: string;
  publishDate: string;
  text: string | null;
  releaseURL: string | null;
  replyingTo: string | null;
  threadSize: number;
  impressions: number | null;
  likes: number | null;
  replies: number | null;
  reposts: number | null;
  quotes: number | null;
  bookmarks: number | null;
  profileClicks: number | null;
  engagements: number | null;
  engagementRate: number | null;
  medianMultiple: number | null;
  windows: { window: string; impressions: number | null }[];
}

export interface InsightsSlot {
  // 0 is Sunday
  weekday: number;
  time: string;
  posts: number;
  impressions: number | null;
}

export interface Insights {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  totals: InsightsTotals;
  previousTotals: InsightsTotals;
  days: (InsightsTotals & { date: string })[];
  medianDays: number;
  originals: InsightsTotals & { median: number | null };
  replies: InsightsTotals & { median: number | null };
  bestHour: {
    hour: number;
    posts: number;
    engagements: number;
    hours: { hour: number; posts: number; engagements: number | null }[];
  } | null;
  streak: { current: number; longest: number };
  followers: {
    value: number;
    asOf: string;
    previous: number | null;
    snapshots: { date: string; value: number }[];
  } | null;
  verified: { goal: number; impressions: number | null; asOf: string | null };
  slots: InsightsSlot[];
  posts: InsightsPost[];
}

export const useInsights = (from: string, to: string) => {
  const load = useLoad();
  return useSWR<Insights>(`/insights?from=${from}&to=${to}`, load, {
    revalidateOnFocus: false,
    keepPreviousData: true,
  });
};

const exact = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

// "9.4K", or a dash when it wasn't ingested
export const formatCount = (value: number | null) =>
  value === null ? '–' : compact.format(value);
export const formatExact = (value: number | null) =>
  value === null ? undefined : exact.format(value);
export const formatRate = (value: number | null) =>
  value === null ? '–' : `${(value * 100).toFixed(1)}%`;

// "Dec 6", for a YYYY-MM-DD day
export const formatDate = (date: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  }).format(new Date(`${date}T00:00:00Z`));

// "5 PM", "8:30 AM", for an ET wall clock
export const formatHour = (hour: number, minute = 0) =>
  `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${
    hour < 12 ? 'AM' : 'PM'
  }`;
