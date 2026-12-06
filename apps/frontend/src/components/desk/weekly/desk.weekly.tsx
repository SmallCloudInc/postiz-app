'use client';

import { FC, ReactNode, useCallback, useMemo } from 'react';
import clsx from 'clsx';
import { useRouter, useSearchParams } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskCard } from '@gitroom/frontend/components/desk/ui/card';
import { DeskEmptyState, DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { etDateOf } from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import { addDays } from '@gitroom/frontend/components/desk/queue/desk.queue.list';
import { DeskWeeklyPostsChart } from '@gitroom/frontend/components/desk/weekly/desk.weekly.charts';
import { DeskWeeklyVerified } from '@gitroom/frontend/components/desk/weekly/desk.weekly.verified';
import {
  formatDate,
  formatNumber,
  mondayOf,
  readWeekly,
  useWeeklyOverview,
  useWeeklyReview,
  WeeklyPost,
  WeeklySections,
} from '@gitroom/frontend/components/desk/weekly/desk.weekly.data';

// Weekly (SMA-88): his verified progress, then Social's review of the week in
// ?week= (its Monday, ET). Without one, the newest week with a review.
export const DeskWeekly: FC = () => {
  const t = useT();
  const router = useRouter();
  const search = useSearchParams();
  const overview = useWeeklyOverview();
  const thisWeek = mondayOf(etDateOf(new Date()))!;
  const asked = mondayOf(search.get('week'));
  const newest = overview.data?.latestReview || thisWeek;
  const week = asked || (overview.data || overview.error ? newest : null);
  const review = useWeeklyReview(week);
  const sections = useMemo(
    () => (review.data?.payload ? readWeekly(review.data.payload) : null),
    [review.data]
  );
  const open = useCallback(
    (date: string) => router.push(`/weekly?week=${date}`),
    [router]
  );
  const error = overview.error || review.error;

  return (
    <DeskPage
      crumb
      title={t('desk_nav_weekly', 'Weekly')}
      width={1120}
      actions={
        <span className="inline-flex items-center rounded-[8px] shadow-[inset_0_0_0_1px_var(--desk-border)]">
          <DeskIconButton
            icon="left"
            size="sm"
            label={t('desk_queue_previous_week', 'Previous week')}
            disabled={!week}
            onClick={() => week && open(addDays(week, -7))}
          />
          <DeskButton variant="ghost" size="sm" aria-pressed={week === newest} onClick={() => router.push('/weekly')}>
            {t('desk_weekly_latest', 'Latest')}
          </DeskButton>
          <DeskIconButton
            icon="right"
            size="sm"
            label={t('desk_queue_next_week', 'Next week')}
            disabled={!week || week >= thisWeek}
            onClick={() => week && open(addDays(week, 7))}
          />
        </span>
      }
    >
      <div className="flex flex-col gap-[32px]">
        {!!week && (
          <div className="flex flex-col gap-[4px]">
            <h1 className="text-[28px] leading-[34px] font-[700] tracking-[-0.02em] text-desk-text">
              {t('desk_queue_week_of', 'Week of {{date}}', { date: formatDate(week) })}
            </h1>
            <p className="text-[14px] font-[500] text-desk-muted">
              {formatDate(week)} – {formatDate(addDays(week, 6))}
              {sections?.capturedAt &&
                ` · ${t('desk_weekly_captured', 'stats from {{date}}', { date: sections.capturedAt })}`}
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="px-[12px] py-[8px] rounded-[8px] bg-desk-danger-soft text-desk-danger text-[13px] font-[600]">
            {t('desk_weekly_error', 'Couldn’t load the week: {{message}}', { message: error.message })}
          </p>
        )}
        {overview.data && <DeskWeeklyVerified snapshots={overview.data.verifiedSnapshots} />}
        {sections ? (
          <DeskWeeklyReview sections={sections} />
        ) : review.data === undefined ? (
          !error && <DeskSkeleton lines={8} />
        ) : (
          <DeskEmptyState
            title={t('desk_weekly_none', 'No review for this week yet')}
            description={t('desk_weekly_none_text', 'Social publishes the week’s review on Sunday.')}
          />
        )}
      </div>
    </DeskPage>
  );
};

const Section: FC<{ title: ReactNode; children: ReactNode }> = ({ title, children }) => (
  <section className="min-w-0 flex flex-col gap-[12px]">
    <h2 className="text-[15px] font-[700] text-desk-text">{title}</h2>
    {children}
  </section>
);

// Social's review; a section with nothing in it isn't shown
const DeskWeeklyReview: FC<{ sections: WeeklySections }> = ({ sections }) => {
  const t = useT();
  const stats = [
    { value: sections.postCount, label: t('desk_weekly_posts', 'posts') },
    { value: sections.impressions, label: t('desk_weekly_impressions', 'public impressions') },
    { value: sections.average, label: t('desk_weekly_average', 'average per post') },
    { value: sections.median, label: t('desk_weekly_median', '30-day median') },
  ].filter((s) => s.value !== null);
  if (
    !stats.length &&
    !sections.replies &&
    Object.values(sections).every((s) => !Array.isArray(s) || !s.length)
  ) {
    return (
      <DeskEmptyState
        title={t('desk_weekly_unreadable', 'Nothing to show in this review')}
        description={t('desk_weekly_unreadable_text', 'Social published it without any section this page knows.')}
      />
    );
  }
  return (
    <>
      {!!stats.length && (
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-[24px]">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col-reverse justify-end gap-[4px]">
              <dt className="text-[13px] font-[600] text-desk-muted">{s.label}</dt>
              <dd className="text-[36px] leading-[44px] font-[700] tracking-[-0.02em] text-desk-text">
                {formatNumber(s.value!)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {sections.posts.some((p) => p.impressions !== null) && (
        <Section title={t('desk_weekly_by_post', 'Public impressions by post')}>
          <DeskWeeklyPostsChart posts={sections.posts} median={sections.median} />
        </Section>
      )}
      {!!sections.posts.length && (
        <Section title={t('desk_weekly_every_post', 'Every post')}>
          <DeskWeeklyTable posts={sections.posts} />
        </Section>
      )}
      {(!!sections.top.length || !!sections.bottom.length) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-[24px]">
          <DeskWeeklyRanked title={t('desk_weekly_top', 'What did best')} posts={sections.top} />
          <DeskWeeklyRanked title={t('desk_weekly_bottom', 'What did worst')} posts={sections.bottom} />
        </div>
      )}
      <DeskWeeklyLines title={t('desk_weekly_patterns', 'Patterns')} items={sections.patterns} />
      <DeskWeeklyLines title={t('desk_weekly_hooks', 'Hook ideas')} items={sections.hookIdeas} ordered />
      <DeskWeeklyLines title={t('desk_weekly_changes', 'Proposed changes')} items={sections.proposedChanges} ordered />
      <DeskWeeklyLines title={t('desk_weekly_last_changes', 'Last week’s changes and results')} items={sections.lastWeekChanges} />
      <DeskWeeklyLines title={t('desk_weekly_learnings', 'Learnings')} items={sections.learnings} />
      {sections.replies && (
        <Section title={t('desk_nav_replies', 'Replies')}>
          <p className="text-[14px] font-[500] text-desk-text break-words">{sections.replies}</p>
        </Section>
      )}
      {!!sections.notes.length && (
        <details className="text-[13px] font-[500] text-desk-muted">
          <summary className="w-fit cursor-pointer font-[600] hover:text-desk-text">
            {t('desk_weekly_notes', 'How this was counted')}
          </summary>
          <div className="flex flex-col gap-[6px] pt-[8px] break-words">
            {sections.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        </details>
      )}
    </>
  );
};

const PostLink: FC<{ post: WeeklyPost }> = ({ post }) =>
  post.url ? (
    <a href={post.url} target="_blank" rel="noopener noreferrer" className="rounded-[4px] hover:text-desk-accent hover:underline">
      {post.summary}
    </a>
  ) : (
    <>{post.summary}</>
  );

// one row per post; a column no post has a value for isn't shown
const DeskWeeklyTable: FC<{ posts: WeeklyPost[] }> = ({ posts }) => {
  const t = useT();
  const count = (value: number | null) => (value === null ? null : formatNumber(value));
  const all: { label: string; number?: boolean; cell: (post: WeeklyPost) => string | null }[] = [
    { label: t('desk_weekly_col_impressions', 'Impressions'), number: true, cell: (p) => count(p.impressions) },
    {
      label: t('desk_weekly_col_multiple', '× median'),
      number: true,
      cell: (p) => (p.multiple === null ? null : `${formatNumber(p.multiple)}×`),
    },
    { label: t('desk_weekly_col_score', 'Weighted score'), number: true, cell: (p) => count(p.weightedScore) },
    { label: t('desk_weekly_col_topic', 'Topic'), cell: (p) => p.topic },
    { label: t('desk_weekly_col_type', 'Type'), cell: (p) => p.type },
    { label: t('desk_weekly_col_hook', 'Hook shape'), cell: (p) => p.hookShape },
    { label: t('desk_weekly_col_length', 'Length'), cell: (p) => p.length },
    { label: t('desk_weekly_col_media', 'Media'), cell: (p) => p.media },
    { label: t('desk_weekly_col_slot', 'Slot (ET)'), cell: (p) => p.slot },
    { label: t('desk_weekly_col_trend', 'Trend'), cell: (p) => p.trend },
  ];
  const columns = all.filter((c) => posts.some((p) => c.cell(p) !== null));
  const head = 'px-[10px] py-[8px] text-[12px] font-[700] text-desk-muted whitespace-nowrap';
  return (
    <div
      role="region"
      aria-label={t('desk_weekly_every_post', 'Every post')}
      tabIndex={0}
      className="overflow-x-auto rounded-[12px] shadow-[inset_0_0_0_1px_var(--desk-border)]"
    >
      <table className="w-full text-[13px] font-[500] text-desk-text">
        <thead>
          <tr className="border-b border-desk-border">
            <th scope="col" className={clsx(head, 'text-start')}>
              {t('desk_weekly_col_post', 'Post')}
            </th>
            {columns.map((c) => (
              <th key={c.label} scope="col" className={clsx(head, c.number ? 'text-end' : 'text-start')}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {posts.map((post) => (
            <tr key={post.key} className="border-b last:border-b-0 border-desk-border align-top">
              <th scope="row" className="min-w-[180px] px-[10px] py-[8px] text-start font-[600]">
                <PostLink post={post} />
                {post.note && <span className="block text-[12px] font-[500] text-desk-muted">{post.note}</span>}
              </th>
              {columns.map((c) => (
                <td
                  key={c.label}
                  className={clsx('px-[10px] py-[8px] whitespace-nowrap', c.number ? 'text-end tabular-nums' : 'text-start')}
                >
                  {c.cell(post) ?? '–'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const DeskWeeklyRanked: FC<{ title: string; posts: WeeklyPost[] }> = ({ title, posts }) => {
  const t = useT();
  return !posts.length ? null : (
    <Section title={title}>
      {posts.map((post) => (
        <DeskCard key={post.key} muted className="flex flex-col gap-[4px] break-words">
          <p className="text-[14px] font-[600] text-desk-text">
            <PostLink post={post} />
          </p>
          <p className="text-[13px] font-[500] text-desk-muted">
            {[
              post.impressions !== null &&
                t('desk_weekly_count_impressions', '{{value}} impressions', { value: formatNumber(post.impressions) }),
              post.multiple !== null && `${formatNumber(post.multiple)}×`,
              post.slot,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {post.note && <p className="text-[13px] font-[500] text-desk-text">{post.note}</p>}
        </DeskCard>
      ))}
    </Section>
  );
};

const DeskWeeklyLines: FC<{
  title: string;
  items: { text: string; more: string | null }[];
  ordered?: boolean;
}> = ({ title, items, ordered }) => {
  const List = ordered ? 'ol' : 'ul';
  return !items.length ? null : (
    <Section title={title}>
      <List className={clsx('ps-[20px] flex flex-col gap-[8px] text-[14px] font-[500] text-desk-text', ordered ? 'list-decimal' : 'list-disc')}>
        {items.map((item, i) => (
          <li key={i} className="break-words">
            {item.text}
            {item.more && <span className="block text-[13px] text-desk-muted">{item.more}</span>}
          </li>
        ))}
      </List>
    </Section>
  );
};
