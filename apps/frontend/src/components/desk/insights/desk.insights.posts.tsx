'use client';

import { FC, useCallback, useMemo, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskTabs } from '@gitroom/frontend/components/desk/ui/tabs';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import {
  etDateOf,
  formatDayTime,
  formatSlotTime,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import {
  formatCount,
  formatExact,
  formatRate,
  Insights,
  InsightsPost,
} from '@gitroom/frontend/components/desk/insights/desk.insights.data';

export type InsightsSort =
  | 'latest'
  | 'impressions'
  | 'likes'
  | 'replies'
  | 'reposts'
  | 'bookmarks'
  | 'engagementRate';

const COLUMNS = [
  'impressions',
  'likes',
  'replies',
  'reposts',
  'bookmarks',
  'engagementRate',
] as const;
const PAGE = 20;

export const useInsightsLabels = (): Record<InsightsSort, string> => {
  const t = useT();
  return {
    latest: t('desk_insights_latest', 'Latest'),
    impressions: t('desk_insights_impressions', 'Impressions'),
    likes: t('desk_insights_likes', 'Likes'),
    replies: t('desk_insights_replies', 'Replies'),
    reposts: t('desk_insights_reposts', 'Reposts'),
    bookmarks: t('desk_insights_bookmarks', 'Bookmarks'),
    engagementRate: t('desk_insights_rate', 'Eng. rate'),
  };
};

// A CSV cell. Text that a spreadsheet would run as a formula ("=", "+", "-"
// or "@" first, as in "@handle thanks") is kept as text.
const csvCell = (value: string | number | null) => {
  const text =
    typeof value === 'string' && /^\s*[=+\-@]/.test(value) ? `'${value}` : `${value ?? ''}`;
  return `"${text.replace(/"/g, '""')}"`;
};

export const DeskInsightsPosts: FC<{ data: Insights; sort: InsightsSort }> = ({ data, sort }) => {
  const t = useT();
  const labels = useInsightsLabels();
  const [kind, setKind] = useState<'all' | 'reply'>('all');
  const [shown, setShown] = useState(PAGE);

  const posts = useMemo(
    () =>
      data.posts
        .filter((post) => kind === 'all' || post.kind === kind)
        .sort(
          (a, b) =>
            (sort === 'latest' ? 0 : (b[sort] ?? -1) - (a[sort] ?? -1)) ||
            Date.parse(b.publishDate) - Date.parse(a.publishDate)
        ),
    [data.posts, kind, sort]
  );
  // the best value of each column is bold
  const best = useMemo(
    () =>
      Object.fromEntries(
        COLUMNS.map((name) => [name, Math.max(...posts.map((post) => post[name] ?? 0))])
      ),
    [posts]
  );

  const exportCsv = useCallback(() => {
    const lines = [
      [
        'Post ID', 'Kind', 'Published (ET)', 'Text', 'Replying to', 'Link',
        'Impressions', 'Likes', 'Replies', 'Reposts', 'Quotes', 'Bookmarks',
        'Profile clicks', 'Engagements', 'Engagement rate', 'Times median',
      ],
      ...posts.map((post) => [
        post.postId,
        post.kind,
        `${etDateOf(new Date(post.publishDate))} ${formatSlotTime(new Date(post.publishDate))}`,
        post.text,
        post.replyingTo,
        post.releaseURL,
        post.impressions,
        post.likes,
        post.replies,
        post.reposts,
        post.quotes,
        post.bookmarks,
        post.profileClicks,
        post.engagements,
        post.engagementRate === null ? null : post.engagementRate.toFixed(4),
        post.medianMultiple === null ? null : post.medianMultiple.toFixed(2),
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob(['﻿' + lines.map((line) => line.map(csvCell).join(',')).join('\n')], {
        type: 'text/csv;charset=utf-8',
      })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `insights-${data.from}-${data.to}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [posts, data.from, data.to]);

  return (
    <section aria-labelledby="desk-insights-posts" className="flex flex-col gap-[8px]">
      <div className="flex items-center gap-[12px]">
        <h2 id="desk-insights-posts" className="text-[18px] font-[700] text-desk-text">
          {t('desk_insights_posts', 'Posts')}
        </h2>
        <DeskTabs
          variant="segmented"
          label={t('desk_insights_show', 'Show')}
          value={kind}
          onChange={(next) => {
            setKind(next);
            setShown(PAGE);
          }}
          items={[
            { value: 'all', label: t('desk_insights_all', 'All') },
            { value: 'reply', label: labels.replies },
          ]}
        />
        <DeskButton className="ms-auto" onClick={exportCsv} disabled={!posts.length}>
          <DeskIcon name="download" size={14} />
          CSV
        </DeskButton>
      </div>
      {!posts.length ? (
        <p className="py-[24px] text-[13px] font-[500] text-desk-muted">
          {t('desk_insights_no_replies', 'No replies published in this range.')}
        </p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[820px] text-[14px]">
            <thead>
              <tr className="border-b border-desk-border text-[12px] text-desk-muted">
                <th scope="col" className="py-[10px] px-[4px] font-[600] text-start">
                  {t('desk_insights_post', 'Post')}
                </th>
                {COLUMNS.map((name) => (
                  <th
                    key={name}
                    scope="col"
                    aria-sort={sort === name ? 'descending' : undefined}
                    className="w-[84px] py-[10px] px-[4px] font-[600] text-end"
                  >
                    {labels[name]}
                  </th>
                ))}
                <th scope="col" className="w-[40px]">
                  <span className="sr-only">{t('desk_insights_link', 'Link')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {posts.slice(0, shown).map((post) => (
                <PostRow key={post.postId} post={post} best={best} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {posts.length > shown && (
        <DeskButton variant="ghost" className="self-center" onClick={() => setShown(shown + PAGE)}>
          {t('desk_insights_more', 'Show more')}
        </DeskButton>
      )}
    </section>
  );
};

const PostRow: FC<{ post: InsightsPost; best: Record<string, number> }> = ({ post, best }) => {
  const t = useT();
  const windows = post.windows.filter((w) => w.impressions !== null);
  return (
    <tr className="border-b border-desk-border">
      <td className="py-[14px] px-[4px]">
        {!!post.replyingTo && (
          <div className="text-[12px] font-[500] text-desk-muted">
            {t('desk_insights_replying_to', 'Replying to')}{' '}
            <span className="text-desk-accent">@{post.replyingTo}</span>
          </div>
        )}
        <div className="line-clamp-2 break-words font-[500] text-desk-text">{post.text}</div>
        <div className="text-[12px] font-[500] text-desk-muted">
          {[
            post.threadSize > 1 &&
              t('desk_insights_thread', 'Thread · {{size}}', { size: post.threadSize }),
            formatDayTime(new Date(post.publishDate)),
            // public impressions after publishing
            ...windows.map((w) => `${w.window} ${formatCount(w.impressions)}`),
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </td>
      {COLUMNS.map((name) => {
        const value = post[name];
        return (
          <td
            key={name}
            title={name === 'engagementRate' ? undefined : formatExact(value)}
            className={clsx(
              'px-[4px] text-end tabular-nums',
              value && value === best[name]
                ? 'font-[700] text-desk-text'
                : 'font-[500] text-desk-muted'
            )}
          >
            {name === 'engagementRate' ? formatRate(value) : formatCount(value)}
            {name === 'impressions' && post.medianMultiple !== null && (
              <div className="text-[12px] font-[500] text-desk-muted whitespace-nowrap">
                {t('desk_insights_times_median', '{{times}}× median', {
                  times: post.medianMultiple.toFixed(1),
                })}
              </div>
            )}
          </td>
        );
      })}
      <td className="text-end">
        {!!post.releaseURL && (
          <a
            href={post.releaseURL}
            target="_blank"
            rel="noreferrer"
            aria-label={t('desk_insights_open_post', 'Open the post')}
            className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-[8px] text-desk-muted hover:text-desk-text hover:bg-desk-subtle"
          >
            <DeskIcon name="external" size={14} />
          </a>
        )}
      </td>
    </tr>
  );
};
