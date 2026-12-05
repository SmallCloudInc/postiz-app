'use client';

import { FC, useCallback, useMemo, useState } from 'react';
import useSWR from 'swr';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import {
  REVIEW_TIMEZONE,
  ReviewCard,
  ReviewPost,
  ReviewVariant,
} from '@gitroom/frontend/components/review/review.card';
import {
  ApproveDayConfirm,
  ApproveDayReport,
  ApproveDayResult,
} from '@gitroom/frontend/components/review/review.approve.day';

dayjs.extend(utc);

interface ReviewDay {
  date: string;
  timezone: string;
  posts: ReviewPost[];
}

// today's date on the board's clock, YYYY-MM-DD
const todayInReviewTimezone = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: REVIEW_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

// a YYYY-MM-DD date moved by whole days, without any timezone in the way
const shiftDate = (date: string, days: number) =>
  dayjs.utc(date).add(days, 'day').format('YYYY-MM-DD');

const useReviewDay = (date: string) => {
  const fetch = useFetch();
  const load = useCallback(
    async (path: string): Promise<ReviewDay> => {
      const response = await fetch(path);
      if (!response.ok) {
        throw new Error('Could not load the review board');
      }
      return response.json();
    },
    [fetch]
  );

  return useSWR(
    `/reviews?date=${date}&timezone=${encodeURIComponent(REVIEW_TIMEZONE)}`,
    load,
    { revalidateOnFocus: false }
  );
};

export const ReviewBoard: FC = () => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const [date, setDate] = useState(todayInReviewTimezone);
  const { data, isLoading, error, mutate } = useReviewDay(date);
  const { data: integrations } = useIntegrationList();
  const [saving, setSaving] = useState<string | null>(null);
  const [preview, setPreview] = useState<ApproveDayResult | null>(null);
  const [approving, setApproving] = useState(false);
  const [approved, setApproved] = useState<ApproveDayResult | null>(null);

  const changeDate = useCallback((next: string) => {
    setPreview(null);
    setApproved(null);
    setDate(next);
  }, []);

  // the human go for the day: a dry run first for the confirm step, then the
  // server schedules each card it can and says which ones it refused
  const approveDay = useCallback(
    async (dryRun: boolean) => {
      if (approving || saving) {
        return;
      }
      setApproving(true);
      try {
        const response = await fetch('/reviews/approve-day', {
          method: 'POST',
          body: JSON.stringify({ date, timezone: REVIEW_TIMEZONE, dryRun }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          toaster.show(
            (Array.isArray(body?.message)
              ? body.message.join(', ')
              : body?.message) ||
              t('review_approve_day_failed', 'Could not approve the day'),
            'warning'
          );
          return;
        }
        const result: ApproveDayResult = await response.json();
        if (dryRun) {
          setApproved(null);
          setPreview(result);
          return;
        }
        setPreview(null);
        setApproved(result);
      } catch (err) {
        toaster.show(
          t('review_approve_day_failed', 'Could not approve the day'),
          'warning'
        );
      } finally {
        setApproving(false);
        // after a dry run too, so a card planned since the board loaded shows
        mutate();
      }
    },
    [approving, saving, date, fetch, toaster, mutate, t]
  );

  const dayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }).format(dayjs.utc(date).toDate()),
    [date]
  );

  const selectVariant = useCallback(
    async (post: ReviewPost, variant: ReviewVariant) => {
      if (saving || post.selectedVariant === variant) {
        return;
      }
      setSaving(post.postId);
      try {
        const response = await fetch(`/reviews/${post.postId}/variant`, {
          method: 'PUT',
          body: JSON.stringify({ variant }),
        });

        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          toaster.show(
            body?.message ||
              t('review_variant_failed', 'Could not change the variant'),
            'warning'
          );
          mutate();
          return;
        }

        mutate(
          (current) =>
            current && {
              ...current,
              posts: current.posts.map((p) =>
                p.postId === post.postId
                  ? { ...p, selectedVariant: variant }
                  : p
              ),
            },
          { revalidate: false }
        );
      } catch (err) {
        toaster.show(
          t('review_variant_failed', 'Could not change the variant'),
          'warning'
        );
      } finally {
        setSaving(null);
      }
    },
    [saving, fetch, toaster, mutate, t]
  );

  // resolves with the error to show on the card, or nothing once saved
  const editText = useCallback(
    async (post: ReviewPost, content: string): Promise<string | void> => {
      if (saving) {
        return t('review_edit_busy', 'Another card is saving, try again');
      }
      setSaving(post.postId);
      try {
        const response = await fetch(`/reviews/${post.postId}/text`, {
          method: 'PUT',
          body: JSON.stringify({ content }),
        });

        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          mutate();
          return (
            (Array.isArray(body?.message)
              ? body.message.join(', ')
              : body?.message) ||
            t('review_edit_failed', 'Could not save the text')
          );
        }

        const saved = await response.json();
        mutate(
          (current) =>
            current && {
              ...current,
              posts: current.posts.map((p) =>
                p.postId === post.postId
                  ? {
                      ...p,
                      status: saved.status,
                      approvedText: saved.approvedText,
                    }
                  : p
              ),
            },
          { revalidate: false }
        );
      } catch (err) {
        return t('review_edit_failed', 'Could not save the text');
      } finally {
        setSaving(null);
      }
    },
    [saving, fetch, mutate, t]
  );

  return (
    <div className="bg-newBgColorInner flex flex-1 flex-col gap-[20px] p-[20px] mobile:p-[12px] overflow-auto">
      <div className="flex flex-wrap items-center gap-x-[16px] gap-y-[8px]">
        <h2 className="text-[20px] font-[500] flex-1">
          {t('review_board', 'Review board')}
        </h2>
        <div className="flex items-center gap-[8px]">
          <button
            type="button"
            onClick={() => changeDate(shiftDate(date, -1))}
            className="h-[36px] px-[12px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor"
            aria-label={t('review_previous_day', 'Previous day')}
          >
            ‹
          </button>
          <div className="min-w-[220px] text-center text-[14px] font-[500]">
            {dayLabel}
          </div>
          <button
            type="button"
            onClick={() => changeDate(shiftDate(date, 1))}
            className="h-[36px] px-[12px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor"
            aria-label={t('review_next_day', 'Next day')}
          >
            ›
          </button>
          <button
            type="button"
            onClick={() => changeDate(todayInReviewTimezone())}
            className="h-[36px] px-[12px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor text-[14px]"
          >
            {t('review_today', 'Today')}
          </button>
          <button
            type="button"
            disabled={
              !data?.posts?.length || !!preview || approving || !!saving
            }
            onClick={() => approveDay(true)}
            className="h-[36px] px-[14px] rounded-[8px] bg-btnPrimary text-white text-[14px] font-[600] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('review_approve_day', 'Approve day')}
          </button>
        </div>
        <div className="w-full text-[13px] text-textItemBlur">
          {t('review_times_in_et', 'Times are Eastern Time (America/Toronto).')}
        </div>
      </div>

      {!!preview && (
        <ApproveDayConfirm
          preview={preview}
          posts={data?.posts || []}
          integrations={integrations}
          approving={approving}
          onConfirm={() => approveDay(false)}
          onCancel={() => setPreview(null)}
        />
      )}
      {!!approved && (
        <ApproveDayReport
          result={approved}
          posts={data?.posts || []}
          integrations={integrations}
          onClose={() => setApproved(null)}
        />
      )}

      {isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <LoadingComponent />
        </div>
      ) : error ? (
        <div className="text-center text-textItemBlur py-[40px]">
          {t('review_load_failed', 'Could not load the review board')}
        </div>
      ) : !data?.posts?.length ? (
        <div className="text-center text-textItemBlur py-[40px]">
          {t('review_nothing_planned', 'Nothing is planned for this day')}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-[12px] items-start">
          {data.posts.map((post) => (
            <ReviewCard
              key={post.postId}
              post={post}
              integration={integrations?.find(
                (p: any) => p.id === post.integrationId
              )}
              saving={saving === post.postId}
              busy={!!saving}
              onSelectVariant={(variant) => selectVariant(post, variant)}
              onEditText={(content) => editText(post, content)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
