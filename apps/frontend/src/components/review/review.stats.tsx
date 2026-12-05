'use client';

import { FC } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

// The board shows the public metrics Social pushed with ingest-stats, never
// numbers from a live X API call. Public impressions are only ever labeled
// as public; a verifiedImpressions value is its own figure.
export type ReviewMetrics = Record<string, number>;

export interface ReviewStatsWindow {
  capturedAt: string;
  metrics: ReviewMetrics;
}

// the snapshot of each window after the post was published, null when there
// is none (ReviewsService.statsWindows)
export type ReviewStatsWindows = Record<string, ReviewStatsWindow | null>;

const STATS_WINDOWS = ['1h', '24h', '7d'];

const exact = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

const metric = (metrics: ReviewMetrics | null | undefined, name: string) => {
  const value = metrics?.[name];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

// a number, or a dash when it wasn't ingested: missing is not zero
export const StatValue: FC<{ value: number | null }> = ({ value }) => {
  const t = useT();
  if (value === null) {
    return (
      <span
        className="text-textItemBlur"
        title={t('review_stats_not_ingested', 'Not ingested')}
      >
        –
      </span>
    );
  }
  return <span title={exact.format(value)}>{compact.format(value)}</span>;
};

export const TakingOffBadge: FC = () => {
  const t = useT();
  return (
    <div
      title={t(
        'review_taking_off_rule',
        'Within 24h of publishing: at least 500 public impressions and twice the median of the last 30 days'
      )}
      className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full h-[22px] px-[10px] text-[12px] font-bold uppercase tracking-wide border border-btnPrimary text-btnPrimary"
    >
      {t('review_taking_off', 'Taking off')}
    </div>
  );
};

export const ReviewStats: FC<{
  latestStats: ReviewMetrics | null;
  statsUpdatedAt: string | null;
  statsWindows?: ReviewStatsWindows;
  // formats a time on the board's clock
  formatTime: (date: Date) => string;
}> = ({ latestStats, statsUpdatedAt, statsWindows, formatTime }) => {
  const t = useT();

  if (!latestStats) {
    return (
      <div className="rounded-[8px] border border-dashed border-newTableBorder px-[12px] py-[10px] text-[13px] text-textItemBlur">
        {t('review_no_stats_yet', 'No stats yet')}
      </div>
    );
  }

  const metrics = [
    {
      name: 'impressions',
      label: t('review_public_impressions', 'Public impressions'),
    },
    { name: 'likes', label: t('review_stat_likes', 'Likes') },
    { name: 'replies', label: t('review_stat_replies', 'Replies') },
    { name: 'reposts', label: t('review_stat_reposts', 'Reposts') },
    { name: 'quotes', label: t('review_stat_quotes', 'Quotes') },
    { name: 'bookmarks', label: t('review_stat_bookmarks', 'Bookmarks') },
    {
      name: 'profile_clicks',
      label: t('review_stat_profile_clicks', 'Profile clicks'),
    },
  ];
  const verified = metric(latestStats, 'verifiedImpressions');
  const windows = STATS_WINDOWS.map((window) => ({
    window,
    entry: statsWindows?.[window] || null,
  }));
  const hasWindows = windows.some(({ entry }) => entry);

  return (
    <div className="rounded-[8px] border border-newTableBorder px-[12px] py-[10px] flex flex-col gap-[10px] text-[13px]">
      <div className="flex items-center gap-[8px] text-textItemBlur">
        <div>{t('review_public_stats', 'Public stats')}</div>
        <div className="flex-1" />
        {!!statsUpdatedAt && (
          <div>
            {t('review_stats_updated', 'Updated')}{' '}
            {formatTime(new Date(statsUpdatedAt))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-4 mobile:grid-cols-2 gap-x-[12px] gap-y-[8px]">
        {metrics.map(({ name, label }) => (
          <div key={name} className="flex flex-col">
            <div className="text-[15px] font-[600]">
              <StatValue value={metric(latestStats, name)} />
            </div>
            <div className="text-[12px] text-textItemBlur">{label}</div>
          </div>
        ))}
        {verified !== null && (
          <div className="flex flex-col">
            <div className="text-[15px] font-[600]">
              <StatValue value={verified} />
            </div>
            <div className="text-[12px] text-textItemBlur">
              {t('review_verified_impressions', 'Verified impressions')}
            </div>
          </div>
        )}
      </div>
      {hasWindows && (
        <div className="flex flex-col gap-[4px] border-t border-newTableBorder pt-[8px]">
          <div className="text-[12px] text-textItemBlur">
            {t(
              'review_stats_windows',
              'After publishing (public impressions · likes)'
            )}
          </div>
          <div className="grid grid-cols-3 gap-[12px]">
            {windows.map(({ window, entry }) => (
              <div key={window} className="flex flex-col">
                <div className="text-[12px] text-textItemBlur">{window}</div>
                {entry ? (
                  <div className="font-[600]">
                    <StatValue value={metric(entry.metrics, 'impressions')} />
                    {' · '}
                    <StatValue value={metric(entry.metrics, 'likes')} />
                  </div>
                ) : (
                  <div className="text-textItemBlur">
                    {t('review_no_data', 'No data')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
