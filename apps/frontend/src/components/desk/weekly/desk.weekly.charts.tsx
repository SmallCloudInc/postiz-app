'use client';

import { FC, ReactNode, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  formatDate,
  formatNumber,
  WeeklyPost,
} from '@gitroom/frontend/components/desk/weekly/desk.weekly.data';

// Weekly's charts: native SVG in the desk tokens. Positions across are in
// percent and heights in pixels, so they fit any width without measuring.

// the tip over a point; it opens towards the middle near either edge
const ChartTip: FC<{ left: number; children: ReactNode }> = ({ left, children }) => (
  <div
    dir="ltr"
    className={clsx(
      'absolute top-0 z-[10] max-w-[240px] px-[10px] py-[6px] rounded-[8px] bg-desk-text text-desk-bg text-[12px] leading-[16px] font-[600] pointer-events-none',
      left > 70 ? '-translate-x-full' : left > 30 && '-translate-x-1/2'
    )}
    style={{ left: `${left}%` }}
  >
    {children}
  </div>
);

const BARS = 160;
const BARS_TOP = 24;

// Each post's impressions in the order Social lists them, with his 30-day
// median as a line. The table under it holds the same figures.
export const DeskWeeklyPostsChart: FC<{ posts: WeeklyPost[]; median: number | null }> = ({
  posts,
  median,
}) => {
  const t = useT();
  const [over, setOver] = useState<number | null>(null);
  const bars = posts.filter((p) => p.impressions !== null);
  const max = Math.max(...bars.map((p) => p.impressions!), median || 0, 1);
  const y = (value: number) => BARS_TOP + (BARS - BARS_TOP) * (1 - value / max);
  const band = 100 / bars.length;
  const width = bars.length <= 12 ? 20 : bars.length <= 24 ? 10 : 5;
  const best = bars.findIndex((p) => p.impressions === Math.max(...bars.map((b) => b.impressions!)));
  const hovered = over === null ? null : bars[over];
  return (
    <div className="flex flex-col gap-[6px]">
      {median !== null && (
        <div className="flex items-center gap-[8px] text-[12px] font-[600] text-desk-muted">
          <svg width="20" height="2" aria-hidden="true">
            <line x1="0" x2="20" y1="1" y2="1" stroke="var(--desk-text)" strokeWidth="2" strokeDasharray="4 3" />
          </svg>
          {t('desk_weekly_median_line', '30-day median: {{value}}', { value: formatNumber(median) })}
        </div>
      )}
      <div dir="ltr" className="relative" onMouseLeave={() => setOver(null)}>
        <svg
          width="100%"
          height={BARS}
          role="img"
          aria-label={t('desk_weekly_chart_label', 'Public impressions of each post this week')}
          className="block overflow-hidden"
        >
          {bars.map((post, i) => (
            <g key={post.key} onMouseEnter={() => setOver(i)}>
              <rect x={`${i * band}%`} y="0" width={`${band}%`} height={BARS} fill={over === i ? 'var(--desk-surface)' : 'transparent'} />
              {/* runs 4px past the bottom, so only its top corners are round */}
              {!!post.impressions && (
                <rect
                  x={`${(i + 0.5) * band}%`}
                  y={Math.min(y(post.impressions), BARS - 2)}
                  width={width}
                  height={BARS - Math.min(y(post.impressions), BARS - 2) + 4}
                  rx={Math.min(4, width / 2)}
                  transform={`translate(${-width / 2} 0)`}
                  fill="var(--desk-accent)"
                />
              )}
            </g>
          ))}
          <line x1="0" x2="100%" y1={BARS - 0.5} y2={BARS - 0.5} stroke="var(--desk-border)" />
          {median !== null && (
            <line
              x1="0"
              x2="100%"
              y1={y(median)}
              y2={y(median)}
              stroke="var(--desk-text)"
              strokeWidth="2"
              strokeDasharray="4 3"
              pointerEvents="none"
            />
          )}
          {best >= 0 && (
            <text
              x={`${(best + 0.5) * band}%`}
              y={y(bars[best].impressions!) - 8}
              textAnchor={best === 0 && bars.length > 12 ? 'start' : best === bars.length - 1 && bars.length > 12 ? 'end' : 'middle'}
              fill="var(--desk-text)"
              fontSize="12"
              fontWeight="700"
              pointerEvents="none"
            >
              {formatNumber(bars[best].impressions!)}
            </text>
          )}
        </svg>
        {hovered && (
          <ChartTip left={(over! + 0.5) * band}>
            <span className="block">{hovered.summary}</span>
            <span className="block opacity-70">
              {formatNumber(hovered.impressions!)}
              {hovered.multiple !== null && ` · ${formatNumber(hovered.multiple)}×`}
              {hovered.slot && ` · ${hovered.slot}`}
            </span>
          </ChartTip>
        )}
        {/* a day is named once, under its first post */}
        <div aria-hidden="true" className="relative h-[20px] text-[12px] font-[600] text-desk-muted">
          {bars.map(
            (post, i) =>
              post.day &&
              post.day !== bars[i - 1]?.day && (
                <span key={post.key} className="absolute top-[4px] -translate-x-1/2" style={{ left: `${(i + 0.5) * band}%` }}>
                  {post.day}
                </span>
              )
          )}
        </div>
      </div>
    </div>
  );
};

export interface TrendPoint {
  // the ET day of the snapshot
  date: string;
  value: number;
}

const TREND = 72;

// One verified figure over time, oldest first: each point is a snapshot as
// he entered it, never a sum.
export const DeskWeeklyTrend: FC<{ label: string; points: TrendPoint[] }> = ({ label, points }) => {
  const [over, setOver] = useState<number | null>(null);
  const first = Date.parse(points[0].date);
  const span = Date.parse(points[points.length - 1].date) - first || 1;
  const max = Math.max(...points.map((p) => p.value), 1);
  const x = (p: TrendPoint) => 2 + (96 * (Date.parse(p.date) - first)) / span;
  const y = (p: TrendPoint) => 8 + (TREND - 16) * (1 - p.value / max);
  const hovered = over === null ? null : points[over];
  return (
    <div dir="ltr" className="relative flex flex-col gap-[4px]" onMouseLeave={() => setOver(null)}>
      <svg
        width="100%"
        height={TREND}
        role="img"
        aria-label={`${label}: ${points.map((p) => `${formatDate(p.date)} ${formatNumber(p.value)}`).join(', ')}`}
        className="block"
      >
        <line x1="0" x2="100%" y1={TREND - 8} y2={TREND - 8} stroke="var(--desk-border)" />
        {points.slice(1).map((p, i) => (
          <line
            key={p.date}
            x1={`${x(points[i])}%`}
            y1={y(points[i])}
            x2={`${x(p)}%`}
            y2={y(p)}
            stroke="var(--desk-accent)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ))}
        {points.map((p, i) => (
          <g key={p.date} onMouseEnter={() => setOver(i)}>
            <circle cx={`${x(p)}%`} cy={y(p)} r="12" fill="transparent" />
            <circle
              cx={`${x(p)}%`}
              cy={y(p)}
              r={over === i ? 5 : 4}
              fill="var(--desk-accent)"
              stroke="var(--desk-bg)"
              strokeWidth="2"
            />
          </g>
        ))}
      </svg>
      {hovered && (
        <ChartTip left={x(hovered)}>
          <span className="whitespace-nowrap">
            {formatDate(hovered.date)} · {formatNumber(hovered.value)}
          </span>
        </ChartTip>
      )}
      <div className="flex justify-between text-[12px] font-[500] text-desk-muted">
        <span>{formatDate(points[0].date)}</span>
        <span>{formatDate(points[points.length - 1].date)}</span>
      </div>
    </div>
  );
};
