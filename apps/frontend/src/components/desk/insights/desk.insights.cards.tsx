'use client';

import { FC, ReactNode, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskCard } from '@gitroom/frontend/components/desk/ui/card';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskProgressBar } from '@gitroom/frontend/components/desk/ui/feedback';
import { etDateOf } from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import {
  formatCount,
  formatDate,
  formatExact,
  formatHour,
  Insights,
} from '@gitroom/frontend/components/desk/insights/desk.insights.data';

interface SparkPoint {
  date: string;
  // null is a gap: posts went out, but no stats came in
  value: number | null;
}

const SPARK_WIDTH = 180;
const SPARK_HEIGHT = 28;

// The change from the period before. Nothing when there is nothing to
// compare with.
const Change: FC<{ value: number | null; previous: number | null }> = ({
  value,
  previous,
}) => {
  const t = useT();
  if (value === null || !previous) {
    return null;
  }
  const change = Math.round(((value - previous) / previous) * 100);
  return (
    <span
      title={t('desk_insights_previous', 'Before: {{value}}', {
        value: formatExact(previous),
      })}
      className={clsx(
        'text-[12px] font-[700] whitespace-nowrap',
        change > 0
          ? 'text-desk-success'
          : change < 0
          ? 'text-desk-danger'
          : 'text-desk-muted'
      )}
    >
      {change > 0 ? '↑ ' : change < 0 ? '↓ ' : ''}
      {Math.abs(change)}%
    </span>
  );
};

const Stat: FC<{
  label: string;
  value: ReactNode;
  title?: string;
  change?: ReactNode;
  children?: ReactNode;
}> = ({ label, value, title, change, children }) => (
  <DeskCard className="flex flex-col min-w-0">
    <h2 className="text-[13px] font-[600] text-desk-muted truncate">{label}</h2>
    <div className="flex items-baseline gap-[8px]">
      <span
        title={title}
        className="text-[28px] leading-[38px] font-[700] tracking-[-0.02em] text-desk-text whitespace-nowrap"
      >
        {value}
      </span>
      {change}
    </div>
    {children}
  </DeskCard>
);

const Caption: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="min-h-[18px] text-[12px] leading-[18px] font-[500] text-desk-muted">
    {children}
  </div>
);

// A line over the range's days; pointing at it shows that day in the caption.
const Spark: FC<{ points: SparkPoint[]; caption?: ReactNode }> = ({
  points,
  caption,
}) => {
  const [active, setActive] = useState<number | null>(null);
  const time = (point: SparkPoint) => Date.parse(point.date);
  const start = points.length ? time(points[0]) : 0;
  const span = points.length ? time(points[points.length - 1]) - start : 0;
  const max = Math.max(...points.map((p) => p.value ?? 0), 1);
  const x = (point: SparkPoint) =>
    span ? 2 + ((time(point) - start) / span) * (SPARK_WIDTH - 4) : SPARK_WIDTH / 2;
  const y = (value: number) => SPARK_HEIGHT - 2 - (value / max) * (SPARK_HEIGHT - 4);
  const path = points
    .map((point, i) => {
      if (point.value === null) {
        return '';
      }
      const at = `${x(point)} ${y(point.value)}`;
      // a lone point is drawn as a dot (round line caps)
      return i && points[i - 1].value !== null ? `L${at}` : `M${at}L${at}`;
    })
    .join('');
  const shown = active === null ? null : points[active];
  return (
    <>
      <Caption>
        {shown ? `${formatDate(shown.date)} · ${formatCount(shown.value)}` : caption}
      </Caption>
      <svg
        viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className="w-full h-[28px] mt-[6px] text-desk-muted"
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const at = ((e.clientX - box.left) / box.width) * SPARK_WIDTH;
          const nearest = points.reduce(
            (best, point, i) =>
              best < 0 || Math.abs(x(point) - at) < Math.abs(x(points[best]) - at)
                ? i
                : best,
            -1
          );
          setActive(nearest < 0 ? null : nearest);
        }}
        onMouseLeave={() => setActive(null)}
      >
        <rect width={SPARK_WIDTH} height={SPARK_HEIGHT} fill="transparent" />
        {shown && (
          <line
            x1={x(shown)}
            x2={x(shown)}
            y1={0}
            y2={SPARK_HEIGHT}
            stroke="var(--desk-border)"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </>
  );
};

export const DeskInsightsCards: FC<{ data: Insights }> = ({ data }) => {
  const t = useT();
  const { totals, previousTotals, days, followers, bestHour, streak, verified } = data;
  // a day with nothing published is a zero, one still without stats a gap
  const series = (name: 'impressions' | 'engagements' | 'profileClicks') =>
    days.map((day) => ({
      date: day.date,
      value: day.published ? day[name] : 0,
    }));
  const coverage =
    totals.withStats < totals.published
      ? t('desk_insights_coverage', '{{value}} of {{total}} with stats', {
          value: totals.withStats,
          total: totals.published,
        })
      : null;
  // 100% only once the goal is reached
  const progress = ((verified.impressions ?? 0) / verified.goal) * 100;
  const verifiedPercent = progress < 100 ? Math.min(99, Math.round(progress)) : Math.floor(progress);
  const busiest = Math.max(
    ...(bestHour?.hours || []).map((hour) => hour.engagements ?? 0),
    1
  );

  return (
    <div className="flex flex-col gap-[12px]">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-[12px]">
        <Stat
          label={t('desk_insights_followers', 'Verified followers')}
          value={formatCount(followers?.value ?? null)}
          title={formatExact(followers?.value ?? null)}
          change={
            <Change value={followers?.value ?? null} previous={followers?.previous ?? null} />
          }
        >
          {followers ? (
            <Spark
              points={followers.snapshots}
              caption={t('desk_insights_as_of', 'as of {{date}}', {
                date: formatDate(followers.asOf),
              })}
            />
          ) : (
            <Caption>{t('desk_insights_enter_weekly', 'Enter it on Weekly')}</Caption>
          )}
        </Stat>
        <Stat
          label={t('desk_insights_impressions', 'Impressions')}
          value={formatCount(totals.impressions)}
          title={formatExact(totals.impressions)}
          change={<Change value={totals.impressions} previous={previousTotals.impressions} />}
        >
          {totals.impressions === null ? (
            <Caption>{coverage}</Caption>
          ) : (
            <Spark points={series('impressions')} caption={coverage} />
          )}
        </Stat>
        <Stat
          label={t('desk_insights_published', 'Published posts')}
          value={formatCount(totals.published)}
          change={<Change value={totals.published} previous={previousTotals.published} />}
        >
          <Spark points={days.map((day) => ({ date: day.date, value: day.published }))} />
        </Stat>
        <Stat
          label={t('desk_insights_profile_clicks', 'Profile clicks')}
          value={formatCount(totals.profileClicks)}
          title={formatExact(totals.profileClicks)}
          change={
            <Change value={totals.profileClicks} previous={previousTotals.profileClicks} />
          }
        >
          {totals.profileClicks === null ? (
            <Caption>{t('desk_insights_not_ingested', 'Not ingested')}</Caption>
          ) : (
            <Spark points={series('profileClicks')} />
          )}
        </Stat>
        <Stat
          label={t('desk_insights_engagements', 'Engagements')}
          value={formatCount(totals.engagements)}
          title={formatExact(totals.engagements)}
          change={<Change value={totals.engagements} previous={previousTotals.engagements} />}
        >
          {totals.engagements !== null && <Spark points={series('engagements')} />}
        </Stat>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-[12px]">
        <Stat
          label={t('desk_insights_best_hour', 'Best hour')}
          value={bestHour ? formatHour(bestHour.hour) : '–'}
        >
          <Caption>
            {bestHour
              ? t('desk_insights_best_hour_by', 'ET · by average engagements')
              : t('desk_insights_no_engagements', 'No engagements yet')}
          </Caption>
          {bestHour && (
            <div aria-hidden="true" className="flex items-end gap-[2px] h-[30px] mt-[8px]">
              {bestHour.hours.map((hour) => (
                <span
                  key={hour.hour}
                  title={`${formatHour(hour.hour)} · ${formatCount(hour.engagements)}`}
                  className="flex-1 h-full flex items-end"
                >
                  <span
                    className={clsx(
                      'w-full rounded-t-[2px]',
                      hour.hour === bestHour.hour ? 'bg-desk-accent' : 'bg-desk-border'
                    )}
                    style={{
                      height: `${Math.max(8, ((hour.engagements ?? 0) / busiest) * 100)}%`,
                    }}
                  />
                </span>
              ))}
            </div>
          )}
        </Stat>
        <Stat
          label={t('desk_insights_streak', 'Posting streak')}
          value={
            streak.current === 1
              ? t('desk_insights_one_day', '1 day')
              : t('desk_insights_days', '{{days}} days', { days: streak.current })
          }
        >
          <Caption>
            <span className="inline-flex items-center gap-[6px]">
              <DeskIcon name="flame" size={14} className="text-desk-warning" />
              {t('desk_insights_longest', 'Longest: {{days}}', { days: streak.longest })}
            </span>
          </Caption>
        </Stat>
        <Stat
          label={t('desk_insights_verified', 'Verified progress')}
          value={
            verified.impressions === null
              ? '–'
              : `${verifiedPercent}%`
          }
          title={formatExact(verified.impressions)}
        >
          {verified.impressions === null ? (
            <Caption>{t('desk_insights_enter_weekly', 'Enter it on Weekly')}</Caption>
          ) : (
            <div className="flex flex-col gap-[6px] pt-[6px]">
              <DeskProgressBar
                value={verified.impressions}
                max={verified.goal}
                label={t('desk_insights_verified', 'Verified progress')}
              />
              <Caption>
                {t('desk_insights_verified_of', '{{value}} of {{goal}} · as of {{date}}', {
                  value: formatCount(verified.impressions),
                  goal: formatCount(verified.goal),
                  date: verified.asOf ? formatDate(etDateOf(new Date(verified.asOf))) : '–',
                })}
              </Caption>
            </div>
          )}
        </Stat>
        <DeskCard className="min-w-0">
          <table className="w-full text-[13px] text-end">
            <thead>
              <tr className="text-[12px] text-desk-muted">
                <th scope="col" className="pb-[8px] text-[13px] font-[600] text-start">
                  {t('desk_insights_split', 'Originals vs replies')}
                </th>
                <th scope="col" className="pb-[8px] ps-[10px] font-[600]">
                  {t('desk_insights_originals', 'Posts')}
                </th>
                <th scope="col" className="pb-[8px] ps-[10px] font-[600]">
                  {t('desk_insights_replies', 'Replies')}
                </th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['published', t('desk_insights_published_short', 'Published')],
                  ['impressions', t('desk_insights_impressions', 'Impressions')],
                  ['engagements', t('desk_insights_engagements', 'Engagements')],
                  [
                    'median',
                    t('desk_insights_median', '{{days}}-day median', { days: data.medianDays }),
                  ],
                ] as const
              ).map(([name, label]) => (
                <tr key={name}>
                  <th scope="row" className="py-[2px] font-[500] text-desk-muted text-start">
                    {label}
                  </th>
                  <td className="font-[700] text-desk-text" title={formatExact(data.originals[name])}>
                    {formatCount(data.originals[name])}
                  </td>
                  <td className="font-[700] text-desk-text" title={formatExact(data.replies[name])}>
                    {formatCount(data.replies[name])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DeskCard>
      </div>
    </div>
  );
};
