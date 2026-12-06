'use client';

import { FC, useCallback, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import { DeskEmptyState, DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import {
  DeskMenuItem,
  DeskPopover,
  useDeskPopover,
} from '@gitroom/frontend/components/desk/ui/popover';
import { etDateOf } from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import {
  formatDate,
  useInsights,
} from '@gitroom/frontend/components/desk/insights/desk.insights.data';
import { StatsOverdueBanner } from '@gitroom/frontend/components/review/review.stats.overdue';
import { DeskInsightsCards } from '@gitroom/frontend/components/desk/insights/desk.insights.cards';
import { DeskInsightsSlots } from '@gitroom/frontend/components/desk/insights/desk.insights.slots';
import {
  DeskInsightsPosts,
  InsightsSort,
  useInsightsLabels,
} from '@gitroom/frontend/components/desk/insights/desk.insights.posts';

const DEFAULT_DAYS = 30;
// the most days GET /insights reads, as /public/v1/reviews/range
const MAX_DAYS = 62;
const DAY = 86400000;

const isDate = (value: string | null): value is string =>
  !!value &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);
const shift = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
const daysIn = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;

// /insights (SMA-89): how his posts and replies did, from the stats Social
// ingested. Nothing on this page reads X; the account charts that do are the
// classic /analytics, linked at the top.
export const DeskInsights: FC = () => {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const labels = useInsightsLabels();
  const [sort, setSort] = useState<InsightsSort>('latest');

  const today = etDateOf(new Date());
  const asked = { from: params.get('from'), to: params.get('to') };
  const { from, to } =
    isDate(asked.from) && isDate(asked.to)
      ? { from: asked.from, to: asked.to }
      : { from: shift(today, 1 - DEFAULT_DAYS), to: today };
  const { data, error, isLoading, isValidating, mutate } = useInsights(from, to);

  const setRange = useCallback(
    (next: { from: string; to: string }) =>
      router.replace(`/insights?from=${next.from}&to=${next.to}`, { scroll: false }),
    [router]
  );
  const presets = [
    { days: 7, label: t('desk_insights_week', '1 week') },
    { days: 14, label: t('desk_insights_two_weeks', '2 weeks') },
    { days: 30, label: t('desk_insights_month', '1 month') },
    { days: 60, label: t('desk_insights_two_months', '2 months') },
  ];
  const preset = to === today && presets.find((p) => p.days === daysIn(from, to));

  const filters = (
    <div className="flex flex-wrap items-center gap-[8px]">
      <DeskPopover
        className="border border-desk-border"
        trigger={(props) => (
          <DeskButton {...props}>
            <DeskIcon name="weekly" size={14} />
            {preset ? preset.label : t('desk_insights_custom', 'Custom')}
            <DeskIcon name="chevron" size={14} />
          </DeskButton>
        )}
      >
        <RangePanel
          key={`${from}-${to}`}
          from={from}
          to={to}
          today={today}
          presets={presets}
          onChange={setRange}
        />
      </DeskPopover>
      <span className="text-[13px] font-[500] text-desk-muted">
        {t('desk_insights_from', 'From')}{' '}
        <span className="font-[600] text-desk-text">{formatDate(from)}</span>{' '}
        {t('desk_insights_to', 'to')}{' '}
        <span className="font-[600] text-desk-text">{formatDate(to)}</span>
      </span>
      <div className="ms-auto">
        <DeskPopover
          role="menu"
          align="end"
          className="border border-desk-border"
          trigger={(props) => (
            <DeskButton {...props} aria-label={`${t('desk_insights_sort', 'Sort')}: ${labels[sort]}`}>
              {labels[sort]}
              <DeskIcon name="chevron" size={14} />
            </DeskButton>
          )}
        >
          {(Object.keys(labels) as InsightsSort[]).map((name) => (
            <DeskMenuItem
              key={name}
              onSelect={() => setSort(name)}
              trailing={sort === name && <DeskIcon name="check" size={14} />}
            >
              {labels[name]}
            </DeskMenuItem>
          ))}
        </DeskPopover>
      </div>
    </div>
  );

  return (
    <DeskPage
      title={t('desk_nav_insights', 'Insights')}
      width={1140}
      actions={
        <a
          href="/analytics"
          target="_blank"
          rel="noreferrer"
          title={t('desk_insights_classic_hint', 'Account charts in Classic Postiz. They read X.')}
          className="inline-flex items-center gap-[4px] text-[13px] font-[600] text-desk-muted hover:text-desk-text whitespace-nowrap"
        >
          {t('desk_insights_classic', 'Account charts')}
          <DeskIcon name="external" size={12} />
        </a>
      }
    >
      <StatsOverdueBanner className="mb-[24px]" />
      {error ? (
        <div className="flex flex-col gap-[24px]">
          {filters}
          <DeskEmptyState
            title={t('desk_insights_error', 'Insights didn’t load')}
            description={(error as Error).message}
            action={
              <DeskButton onClick={() => mutate()}>{t('desk_insights_retry', 'Try again')}</DeskButton>
            }
          />
        </div>
      ) : isLoading && !data ? (
        <DeskSkeleton lines={8} />
      ) : data ? (
        <div
          aria-busy={isValidating}
          className={clsx(
            'flex flex-col gap-[24px] transition-opacity',
            (data.from !== from || data.to !== to) && 'opacity-60'
          )}
        >
          <DeskInsightsCards data={data} />
          {filters}
          {!data.totals.published ? (
            <DeskEmptyState
              title={t('desk_insights_no_posts', 'Nothing published in this range')}
              description={t(
                'desk_insights_no_posts_hint',
                'Posts and replies sent from the desk show here once they’re out.'
              )}
            />
          ) : (
            <>
              {!data.totals.withStats && (
                <DeskEmptyState
                  title={t('desk_insights_no_stats', 'No stats yet')}
                  description={t(
                    'desk_insights_no_stats_hint',
                    'Social sends them about 1 hour, 24 hours and 7 days after a post goes out.'
                  )}
                />
              )}
              <DeskInsightsPosts key={`${data.from}-${data.to}`} data={data} sort={sort} />
              {data.originals.impressions !== null && <DeskInsightsSlots slots={data.slots} />}
            </>
          )}
        </div>
      ) : null}
    </DeskPage>
  );
};

const RangePanel: FC<{
  from: string;
  to: string;
  today: string;
  presets: { days: number; label: string }[];
  onChange: (range: { from: string; to: string }) => void;
}> = ({ from, to, today, presets, onChange }) => {
  const t = useT();
  const { close } = useDeskPopover();
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const days = isDate(start) && isDate(end) ? daysIn(start, end) : 0;
  const problem =
    days < 1
      ? t('desk_insights_range_order', 'Pick a start and a later end.')
      : days > MAX_DAYS
      ? t('desk_insights_range_max', 'At most {{days}} days.', { days: MAX_DAYS })
      : null;
  const pick = (range: { from: string; to: string }) => {
    onChange(range);
    close();
  };
  return (
    <div className="flex flex-col gap-[2px] w-[240px]">
      {presets.map((preset) => (
        <button
          key={preset.days}
          type="button"
          onClick={() => pick({ from: shift(today, 1 - preset.days), to: today })}
          className="h-[32px] px-[10px] rounded-[6px] text-[13px] font-[500] text-desk-text text-start hover:bg-desk-subtle"
        >
          {preset.label}
        </button>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) {
            pick({ from: start, to: end });
          }
        }}
        className="flex flex-col gap-[8px] mt-[4px] p-[10px] border-t border-desk-border"
      >
        <DeskInput
          type="date"
          label={t('desk_insights_from', 'From')}
          value={start}
          max={today}
          onChange={(e) => setStart(e.target.value)}
        />
        <DeskInput
          type="date"
          label={t('desk_insights_to_label', 'To')}
          value={end}
          max={today}
          error={problem}
          onChange={(e) => setEnd(e.target.value)}
        />
        <DeskButton type="submit" variant="primary" disabled={!!problem}>
          {t('desk_insights_apply', 'Apply')}
        </DeskButton>
      </form>
    </div>
  );
};
