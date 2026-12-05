'use client';

import { FC, useCallback } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  REVIEW_TIMEZONE,
  statsTime,
} from '@gitroom/frontend/components/review/review.card';
import {
  ReviewMetrics,
  StatValue,
  TakingOffBadge,
} from '@gitroom/frontend/components/review/review.stats';

interface ReviewWinner {
  postId: string;
  plannedSlot: string;
  publishDate: string;
  integrationId: string;
  text: string;
  latestStats: ReviewMetrics;
  statsUpdatedAt: string | null;
  impressions: number | null;
  engagements: number | null;
  takingOff: boolean;
}

interface ReviewWinners {
  from: string;
  to: string;
  days: number;
  posts: ReviewWinner[];
}

interface ReviewIntegration {
  id: string;
  name: string;
}

// ranked on the server, ReviewsService.getWinners
const useReviewWinners = (date: string) => {
  const fetch = useFetch();
  const load = useCallback(
    async (path: string): Promise<ReviewWinners> => {
      const response = await fetch(path);
      if (!response.ok) {
        throw new Error('Could not load the winners');
      }
      return response.json();
    },
    [fetch]
  );

  return useSWR(
    `/reviews/winners?date=${date}&timezone=${encodeURIComponent(
      REVIEW_TIMEZONE
    )}`,
    load,
    { revalidateOnFocus: false }
  );
};

// The week's posts that did best by their ingested public stats
export const ReviewWinnersList: FC<{
  date: string;
  integrations?: ReviewIntegration[];
}> = ({ date, integrations }) => {
  const t = useT();
  const { data, error } = useReviewWinners(date);

  return (
    <div className="rounded-[12px] border border-newTableBorder p-[16px] flex flex-col gap-[10px]">
      <div className="flex flex-wrap items-center gap-x-[8px]">
        <div className="text-[15px] font-[600]">
          {t('review_winners', 'Winners')}
        </div>
        {!!data && (
          <div className="text-[13px] text-textItemBlur">
            {data.from} – {data.to}
            {' · '}
            {t(
              'review_winners_ranked',
              'ranked by public impressions, then engagements'
            )}
          </div>
        )}
      </div>
      {error ? (
        <div className="text-[13px] text-textItemBlur">
          {t('review_winners_failed', 'Could not load the winners')}
        </div>
      ) : !data ? null : !data.posts.length ? (
        <div className="text-[13px] text-textItemBlur">
          {t(
            'review_winners_none',
            'No stats have been ingested for this period yet'
          )}
        </div>
      ) : (
        <ol className="flex flex-col gap-[8px]">
          {data.posts.map((post, index) => (
            <li
              key={post.postId}
              className="flex items-center gap-[12px] text-[14px]"
            >
              <div className="w-[20px] shrink-0 font-[600] text-textItemBlur">
                {index + 1}
              </div>
              <div className="flex-1 min-w-0 flex flex-col">
                <div className="truncate" dir="auto">
                  {post.text}
                </div>
                <div className="text-[12px] text-textItemBlur truncate">
                  {integrations?.find((p) => p.id === post.integrationId)
                    ?.name || t('review_unknown_channel', 'Channel')}
                  {' · '}
                  {statsTime.format(new Date(post.publishDate))}
                </div>
              </div>
              {post.takingOff && <TakingOffBadge />}
              <div className="w-[120px] shrink-0 text-end">
                <div className="font-[600]">
                  <StatValue value={post.impressions} />
                </div>
                <div className="text-[12px] text-textItemBlur">
                  {t('review_public_impressions', 'Public impressions')}
                </div>
              </div>
              <div className="w-[120px] shrink-0 text-end mobile:hidden">
                <div className="font-[600]">
                  <StatValue value={post.engagements} />
                </div>
                <div className="text-[12px] text-textItemBlur">
                  {t('review_engagements', 'Engagements')}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};
