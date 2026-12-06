'use client';

import { FC, useCallback } from 'react';
import clsx from 'clsx';
import Link from 'next/link';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { statsTime } from '@gitroom/frontend/components/review/review.card';

interface StatsOverdue {
  days: number;
  posts: {
    postId: string;
    boardDate: string;
    text: string;
    windows: { window: string; dueAt: string }[];
  }[];
}

const SHOWN_POSTS = 3;

// decided on the server, ReviewsService.getStatsOverdue
const useStatsOverdue = () => {
  const fetch = useFetch();
  const load = useCallback(
    async (path: string): Promise<StatsOverdue> => {
      const response = await fetch(path);
      if (!response.ok) {
        throw new Error('Could not load the overdue stats');
      }
      return response.json();
    },
    [fetch]
  );

  return useSWR('/reviews/stats-overdue', load, { refreshInterval: 300000 });
};

// Published posts whose stats never came, whatever day the board is on.
// Nothing when none are overdue. The colours are the desk's light warning
// ones, written out because the classic board has no desk tokens.
export const StatsOverdueBanner: FC<{ className?: string }> = ({
  className,
}) => {
  const t = useT();
  const { data } = useStatsOverdue();

  if (!data?.posts?.length) {
    return null;
  }

  const { posts } = data;
  const more = posts.length - SHOWN_POSTS;

  return (
    <div
      role="alert"
      className={clsx(
        'px-[14px] py-[10px] flex flex-col gap-[6px] rounded-[10px] bg-[#fff4db] text-[#8f5f00] text-[13px] font-[500]',
        className
      )}
    >
      <div className="font-[700]">
        {t('review_stats_overdue', 'Stats overdue')} · {posts.length}
      </div>
      <div>
        {t(
          'review_stats_overdue_hint',
          'No stats came in for these published posts. Social’s webhook may be failing.'
        )}
      </div>
      {posts.slice(0, SHOWN_POSTS).map((post) => (
        <div key={post.postId} className="flex flex-wrap gap-x-[8px]">
          <Link
            href={`/review?date=${post.boardDate}`}
            className="underline truncate max-w-[320px]"
          >
            {post.text}
          </Link>
          <span>
            {post.windows
              .map(
                ({ window, dueAt }) =>
                  `${window} ${t('review_stats_due', 'due')} ${statsTime.format(
                    new Date(dueAt)
                  )}`
              )
              .join(' · ')}
          </span>
        </div>
      ))}
      {more > 0 && (
        <div>
          +{more} {t('review_stats_overdue_more', 'more')}
        </div>
      )}
    </div>
  );
};
