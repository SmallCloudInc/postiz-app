'use client';

import {
  FC,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import clsx from 'clsx';
import { useDrop } from 'react-dnd';
import useSWR from 'swr';
import { useSearchParams } from 'next/navigation';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import { DNDProvider } from '@gitroom/frontend/components/launches/helpers/dnd.provider';
import {
  areYouSure,
  useModals,
} from '@gitroom/frontend/components/layout/new-modal';
import { ExistingDataContextProvider } from '@gitroom/frontend/components/launches/helpers/use.existing.data';
import { AddEditModal } from '@gitroom/frontend/components/new-launch/add.edit.modal';
import { fromUtc } from '@gitroom/frontend/components/layout/set.timezone';
import {
  REVIEW_CARD_DRAG,
  REVIEW_TIMEZONE,
  ReviewCard,
  ReviewCardDragItem,
  ReviewPost,
  ReviewVariant,
} from '@gitroom/frontend/components/review/review.card';
import {
  ApproveDayConfirm,
  ApproveDayReport,
  ApproveDayResult,
} from '@gitroom/frontend/components/review/review.approve.day';
import { ReviewWinnersList } from '@gitroom/frontend/components/review/review.winners';
import { StatsOverdueBanner } from '@gitroom/frontend/components/review/review.stats.overdue';
import {
  isShownReply,
  ReviewReply,
  ReviewReplyCard,
} from '@gitroom/frontend/components/review/review.reply.card';

dayjs.extend(utc);

interface ReviewDay {
  date: string;
  timezone: string;
  posts: ReviewPost[];
  // reply suggestions of the day, in no slot
  replies: ReviewReply[];
}

const HOUR = 3600000;

// a date on the board's clock, YYYY-MM-DD
const reviewDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: REVIEW_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const todayInReviewTimezone = () => reviewDate.format(new Date());

// the ?date=YYYY-MM-DD the board opens on, a day on the board's clock
const isReviewDate = (value: string | null): value is string =>
  !!value &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  dayjs.utc(value).format('YYYY-MM-DD') === value;

const slotLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: REVIEW_TIMEZONE,
  hour: 'numeric',
});

// The start of each hour of the day on the board's clock, in UTC
// milliseconds: 23 or 25 of them when the clocks change. The board's
// timezone must be a whole number of hours from UTC, so its hours start with
// the UTC ones.
const hoursOfDay = (date: string) => {
  const midnight = dayjs.utc(date).valueOf();
  const hours: number[] = [];
  for (let at = midnight - 14 * HOUR; at < midnight + 38 * HOUR; at += HOUR) {
    if (reviewDate.format(at) === date) {
      hours.push(at);
    }
  }
  return hours;
};

// the card keeps its minutes in the hour it is dropped on
const slotInHour = (hour: number, plannedSlot: string) =>
  new Date(hour + (new Date(plannedSlot).getTime() % HOUR));

// one hour of the board, a card dropped on it moves there
const ReviewSlot: FC<{
  hour: number;
  onMove: (postId: string, slot: Date) => void;
  children: ReactNode;
}> = ({ hour, onMove, children }) => {
  const t = useT();
  const [{ over, canDrop }, dropRef] = useDrop(
    () => ({
      accept: REVIEW_CARD_DRAG,
      canDrop: (item: ReviewCardDragItem) => {
        const from = new Date(item.plannedSlot).getTime();
        return (
          (from < hour || from >= hour + HOUR) &&
          slotInHour(hour, item.plannedSlot).getTime() > Date.now()
        );
      },
      drop: (item: ReviewCardDragItem) => {
        onMove(item.postId, slotInHour(hour, item.plannedSlot));
      },
      collect: (monitor) => ({
        over: monitor.isOver(),
        canDrop: monitor.canDrop(),
      }),
    }),
    [hour, onMove]
  );

  return (
    <div
      // @ts-expect-error react-dnd's connector isn't typed as a ref
      ref={dropRef}
      className={clsx(
        'flex gap-[12px] rounded-[12px] p-[6px] border border-dashed',
        canDrop && over
          ? 'border-btnPrimary bg-newBgColor'
          : canDrop
          ? 'border-newTableBorder'
          : 'border-transparent'
      )}
    >
      <div className="w-[56px] shrink-0 pt-[8px] text-[13px] text-textItemBlur">
        {slotLabel.format(hour)}
      </div>
      <div className="flex-1 min-w-0 grid grid-cols-1 xl:grid-cols-2 gap-[12px] items-start min-h-[34px]">
        {children}
        {canDrop && over && (
          <div className="self-center text-[13px] text-textItemBlur">
            {t('review_drop_here', 'Drop here')}
          </div>
        )}
      </div>
    </div>
  );
};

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
  const modal = useModals();
  // the day is in the URL, so a link opens the board on that day
  const searchParams = useSearchParams();
  const dateParam = searchParams.get('date');
  const date = isReviewDate(dateParam) ? dateParam : todayInReviewTimezone();
  const { data, isLoading, error, mutate } = useReviewDay(date);
  const { data: integrations } = useIntegrationList();
  const [saving, setSaving] = useState<string | null>(null);
  // the card whose post is loading into the editor
  const [opening, setOpening] = useState<string | null>(null);
  const [preview, setPreview] = useState<ApproveDayResult | null>(null);
  const [approving, setApproving] = useState(false);
  const [approved, setApproved] = useState<ApproveDayResult | null>(null);

  // a link to another day (the overdue banner) keeps this component mounted:
  // a confirm step must never outlive the day it previewed
  useEffect(() => {
    setPreview(null);
    setApproved(null);
  }, [date]);

  const changeDate = useCallback((next: string) => {
    if (!isReviewDate(next)) {
      return;
    }
    setPreview(null);
    setApproved(null);
    window.history.replaceState(null, '', `/review?date=${next}`);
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

  // moves the card at once, and back if the server refuses
  const moveSlot = useCallback(
    async (postId: string, slot: Date) => {
      if (saving) {
        return;
      }
      setSaving(postId);
      const plannedSlot = slot.toISOString();
      mutate(
        (current) =>
          current && {
            ...current,
            posts: current.posts.map((p) =>
              p.postId === postId
                ? { ...p, plannedSlot, publishDate: plannedSlot }
                : p
            ),
          },
        { revalidate: false }
      );
      try {
        const response = await fetch(`/reviews/${postId}/slot`, {
          method: 'PUT',
          body: JSON.stringify({
            slot: plannedSlot,
            timezone: REVIEW_TIMEZONE,
          }),
        });

        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          toaster.show(
            body?.message || t('review_move_failed', 'Could not move the post'),
            'warning'
          );
          mutate();
        }
      } catch (err) {
        toaster.show(
          t('review_move_failed', 'Could not move the post'),
          'warning'
        );
        mutate();
      } finally {
        setSaving(null);
      }
    },
    [saving, fetch, toaster, mutate, t]
  );

  // saves his edit of a reply card's draft, made on the card
  const saveReply = useCallback(
    async (postId: string, text: string) => {
      if (saving) {
        return false;
      }
      setSaving(postId);
      try {
        const response = await fetch(`/reviews/${postId}/reply-text`, {
          method: 'PUT',
          body: JSON.stringify({ text }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          toaster.show(
            (Array.isArray(body?.message)
              ? body.message.join(', ')
              : body?.message) ||
              t('review_reply_save_failed', 'Could not save the reply'),
            'warning'
          );
          return false;
        }
        return true;
      } catch (err) {
        toaster.show(
          t('review_reply_save_failed', 'Could not save the reply'),
          'warning'
        );
        return false;
      } finally {
        setSaving(null);
        mutate();
      }
    },
    [saving, fetch, toaster, mutate, t]
  );

  // dismisses a reply card, it leaves the Replies section
  const dismissReply = useCallback(
    async (postId: string) => {
      if (saving) {
        return;
      }
      setSaving(postId);
      try {
        const response = await fetch(`/reviews/${postId}/dismiss`, {
          method: 'POST',
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          toaster.show(
            body?.message ||
              t('review_reply_dismiss_failed', 'Could not dismiss the reply'),
            'warning'
          );
        }
      } catch (err) {
        toaster.show(
          t('review_reply_dismiss_failed', 'Could not dismiss the reply'),
          'warning'
        );
      } finally {
        setSaving(null);
        mutate();
      }
    },
    [saving, fetch, toaster, mutate, t]
  );

  // Send on a reply card: a dry run checks the card and the post it answers,
  // he confirms what goes out, then it is published now as a reply. Nothing
  // is sent without that confirm.
  const sendReply = useCallback(
    async (reply: ReviewReply) => {
      if (saving) {
        return;
      }
      const failed = async (response: Response) => {
        const body = await response.json().catch(() => ({}));
        toaster.show(
          (Array.isArray(body?.message)
            ? body.message.join(', ')
            : body?.message) ||
            t('review_reply_send_failed', 'Could not send the reply'),
          'warning'
        );
      };

      setSaving(reply.postId);
      try {
        const check = await fetch(`/reviews/${reply.postId}/send`, {
          method: 'POST',
          body: JSON.stringify({ dryRun: true }),
        });
        if (!check.ok) {
          await failed(check);
          return;
        }
        const preview: { text: string; alreadyReplied: boolean } =
          await check.json();
        // the card isn't saving while he reads the confirm step
        setSaving(null);

        const confirmed = await areYouSure({
          title: t('review_reply_send_title', 'Send this reply now?'),
          description: (
            <div className="flex flex-col gap-[8px] text-start">
              <div>
                {t('review_reply_to', 'Reply to')}{' '}
                <strong>@{reply.authorHandle}</strong>
              </div>
              <div
                dir="auto"
                className="text-textItemBlur whitespace-pre-wrap break-words"
              >
                {preview.text}
              </div>
              {preview.alreadyReplied && (
                <div className="text-red-400">
                  {t(
                    'review_reply_send_already_replied',
                    'You already sent a reply to this post.'
                  )}
                </div>
              )}
              <div>
                {t(
                  'review_reply_send_goes_live',
                  'It is posted right away as a reply and goes live on the channel.'
                )}
              </div>
            </div>
          ) as any,
          approveLabel: t('review_reply_send_yes', 'Yes, send it'),
          cancelLabel: t('no_cancel', 'No, cancel!'),
        });
        if (!confirmed) {
          return;
        }

        setSaving(reply.postId);
        const response = await fetch(`/reviews/${reply.postId}/send`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        if (!response.ok) {
          await failed(response);
          return;
        }
        toaster.show(
          t('review_reply_sending_toast', 'Sending the reply'),
          'success'
        );
      } catch (err) {
        toaster.show(
          t('review_reply_send_failed', 'Could not send the reply'),
          'warning'
        );
      } finally {
        setSaving(null);
        mutate();
      }
    },
    [saving, fetch, toaster, mutate, t]
  );

  const hours = useMemo(() => hoursOfDay(date), [date]);
  const replies = useMemo(
    () => (data?.replies || []).filter(isShownReply),
    [data]
  );

  // After the editor saved the post (or deleted it): the board records the
  // saved text on the card's review, then reloads the day.
  const editorSaved = useCallback(
    async (postId: string) => {
      try {
        const response = await fetch(`/reviews/${postId}/editor-save`, {
          method: 'POST',
        });
        // a post deleted in the editor has no card left to update
        if (!response.ok && response.status !== 404) {
          toaster.show(
            t(
              'review_editor_save_failed',
              'The post was saved, but the board could not record the edit'
            ),
            'warning'
          );
        }
      } catch (err) {
        toaster.show(
          t(
            'review_editor_save_failed',
            'The post was saved, but the board could not record the edit'
          ),
          'warning'
        );
      } finally {
        mutate();
      }
    },
    [fetch, toaster, mutate, t]
  );

  // Opens the card's post in the post editor, the modal the calendar opens a
  // post in. The editor saves the post itself, so saving there never
  // schedules it unless the user schedules it there.
  const openEditor = useCallback(
    (postId: string) => async () => {
      if (saving || opening) {
        return;
      }
      setOpening(postId);
      let data: any;
      try {
        // the review doesn't carry the post's group, the post does
        const post = await fetch(`/posts/${postId}`);
        const group = post.ok ? (await post.json())?.group : undefined;
        const response = group ? await fetch(`/posts/group/${group}`) : post;
        if (!response.ok && response.status !== 404) {
          throw new Error('Could not load the post');
        }
        data = group && response.ok ? await response.json() : undefined;
      } catch (err) {
        toaster.show(
          t('review_open_failed', 'Could not open the post, try again'),
          'warning'
        );
        return;
      } finally {
        setOpening(null);
      }
      if (!data?.posts?.length) {
        toaster.show(t('post_not_found', 'Post not found'), 'warning');
        mutate();
        return;
      }

      modal.openModal({
        id: 'add-edit-modal',
        closeOnClickOutside: false,
        removeLayout: true,
        closeOnEscape: false,
        withCloseButton: false,
        askClose: true,
        fullScreen: true,
        classNames: {
          modal: 'w-[100%] max-w-[1400px] text-textColor',
        },
        children: (
          <ExistingDataContextProvider value={data}>
            <AddEditModal
              allIntegrations={integrations.map((p: any) => ({ ...p }))}
              reopenModal={openEditor(postId)}
              mutate={() => editorSaved(postId)}
              integrations={integrations
                .filter((p: any) => p.id === data.integration)
                .map((p: any) => ({
                  ...p,
                  picture: data.integrationPicture,
                }))}
              date={fromUtc(data.posts[0].publishDate)}
            />
          </ExistingDataContextProvider>
        ),
        size: '80%',
        title: ``,
      });
    },
    [
      saving,
      opening,
      fetch,
      toaster,
      mutate,
      modal,
      integrations,
      editorSaved,
      t,
    ]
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
          <input
            type="date"
            value={date}
            onChange={(e) => changeDate(e.target.value)}
            aria-label={t('review_pick_day', 'Pick a day')}
            className="bg-newBgColorInner h-[36px] border border-newTableBorder rounded-[8px] px-[10px] text-[14px] text-textColor"
          />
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

      <StatsOverdueBanner />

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

      <ReviewWinnersList date={date} integrations={integrations} />

      {isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <LoadingComponent />
        </div>
      ) : error ? (
        <div className="text-center text-textItemBlur py-[40px]">
          {t('review_load_failed', 'Could not load the review board')}
        </div>
      ) : !data?.posts?.length && !replies.length ? (
        <div className="text-center text-textItemBlur py-[40px]">
          {t('review_nothing_planned', 'Nothing is planned for this day')}
        </div>
      ) : (
        <>
          {!!replies.length && (
            <div className="flex flex-col gap-[12px]">
              <div className="flex flex-wrap items-baseline gap-x-[12px]">
                <h3 className="text-[16px] font-[600]">
                  {t('review_replies', 'Replies')}
                </h3>
                <div className="text-[13px] text-textItemBlur">
                  {t(
                    'review_replies_hint',
                    'Reply drafts for this day, not on the timeline. Nothing is sent until you press Send and confirm.'
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-[12px] items-start">
                {replies.map((reply) => (
                  <ReviewReplyCard
                    key={reply.postId}
                    reply={reply}
                    integration={integrations?.find(
                      (p: any) => p.id === reply.integrationId
                    )}
                    saving={saving === reply.postId}
                    busy={!!saving || !!opening}
                    onSave={(text) => saveReply(reply.postId, text)}
                    onDismiss={() => dismissReply(reply.postId)}
                    onSend={() => sendReply(reply)}
                  />
                ))}
              </div>
            </div>
          )}
          {!!data?.posts?.length && (
            <DNDProvider>
              <div className="flex flex-col gap-[4px]">
                {hours.map((hour) => (
                  <ReviewSlot key={hour} hour={hour} onMove={moveSlot}>
                    {data.posts
                      .filter((post) => {
                        const at = new Date(post.plannedSlot).getTime();
                        return at >= hour && at < hour + HOUR;
                      })
                      .map((post) => (
                        <ReviewCard
                          key={post.postId}
                          post={post}
                          integration={integrations?.find(
                            (p: any) => p.id === post.integrationId
                          )}
                          saving={saving === post.postId}
                          busy={!!saving || !!opening}
                          onSelectVariant={(variant) =>
                            selectVariant(post, variant)
                          }
                          onEdit={openEditor(post.postId)}
                        />
                      ))}
                  </ReviewSlot>
                ))}
              </div>
            </DNDProvider>
          )}
        </>
      )}
    </div>
  );
};
