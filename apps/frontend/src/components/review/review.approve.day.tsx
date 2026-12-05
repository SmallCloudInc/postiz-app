'use client';

import { FC } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  REVIEW_TIMEZONE,
  ReviewPost,
} from '@gitroom/frontend/components/review/review.card';

export interface ApproveDayResult {
  scheduled: { postId: string; state: string; publishDate: string }[];
  refused: { postId: string; status: string; state: string; reason: string }[];
  alreadyScheduled: { postId: string; state: string; publishDate: string }[];
}

interface ReviewIntegration {
  id: string;
  name: string;
}

const slotTime = new Intl.DateTimeFormat('en-US', {
  timeZone: REVIEW_TIMEZONE,
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

const PostLine: FC<{
  post?: ReviewPost;
  integration?: ReviewIntegration;
  date: string;
  note?: string;
}> = ({ post, integration, date, note }) => {
  const t = useT();
  const text = post
    ? post.approvedText ?? post.variants[post.selectedVariant] ?? ''
    : '';
  return (
    <li className="flex gap-[12px] text-[14px]">
      <div className="w-[90px] shrink-0 font-[600]">
        {slotTime.format(new Date(date))}
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="truncate">
          <span className="font-[600]">
            {integration?.name || t('review_unknown_channel', 'Channel')}
          </span>
          {!!text && <span className="text-textItemBlur"> · {text}</span>}
        </div>
        {!!note && <div className="text-[13px] text-red-500">{note}</div>}
      </div>
    </li>
  );
};

// The confirm step before Approve day schedules anything: the server's dry
// run of the day, so the cards listed to go out are the ones it will take,
// and the ones it won't say why.
export const ApproveDayConfirm: FC<{
  preview: ApproveDayResult;
  posts: ReviewPost[];
  integrations?: ReviewIntegration[];
  approving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ preview, posts, integrations, approving, onConfirm, onCancel }) => {
  const t = useT();
  const going = preview.scheduled.length;
  const line = (postId: string, date: string, note?: string) => {
    const post = posts.find((p) => p.postId === postId);
    return (
      <PostLine
        key={postId}
        post={post}
        integration={integrations?.find((p) => p.id === post?.integrationId)}
        date={date || post?.plannedSlot || ''}
        note={note}
      />
    );
  };

  return (
    <div className="border border-newTableBorder rounded-[12px] p-[20px] mobile:p-[14px] flex flex-col gap-[14px]">
      <div className="text-[16px] font-[600]">
        {going
          ? t(
              'review_approve_day_confirm',
              'Schedule {{count}} posts at their planned times?',
              { count: going }
            )
          : t(
              'review_approve_day_none',
              'No card on this day can be scheduled'
            )}
      </div>
      {!!going && (
        <ul className="flex flex-col gap-[8px]">
          {preview.scheduled.map((p) => line(p.postId, p.publishDate))}
        </ul>
      )}
      {!!preview.refused.length && (
        <div className="flex flex-col gap-[8px]">
          <div className="text-[13px] text-textItemBlur">
            {t('review_approve_day_staying', 'These stay drafts:')}
          </div>
          <ul className="flex flex-col gap-[8px]">
            {preview.refused.map((p) => line(p.postId, '', p.reason))}
          </ul>
        </div>
      )}
      {!!preview.alreadyScheduled.length && (
        <div className="flex flex-col gap-[8px]">
          <div className="text-[13px] text-textItemBlur">
            {t('review_approve_day_before', 'Scheduled before, unchanged:')}
          </div>
          <ul className="flex flex-col gap-[8px]">
            {preview.alreadyScheduled.map((p) =>
              line(p.postId, p.publishDate, p.state)
            )}
          </ul>
        </div>
      )}
      <div className="text-[13px] text-textItemBlur">
        {t(
          'review_approve_day_note',
          'Nothing is published now. Each post goes out at its time, and only drafts without links, at least 2 minutes and at most 92 days ahead, are scheduled.'
        )}
      </div>
      <div className="flex items-center gap-[8px]">
        <button
          type="button"
          disabled={approving || !going}
          onClick={onConfirm}
          className="h-[36px] px-[14px] rounded-[8px] bg-btnPrimary text-white text-[14px] font-[600] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {approving
            ? t('review_approve_day_scheduling', 'Scheduling…')
            : t('review_approve_day_schedule', 'Schedule {{count}} posts', {
                count: going,
              })}
        </button>
        <button
          type="button"
          disabled={approving}
          onClick={onCancel}
          className="h-[36px] px-[14px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor text-[14px]"
        >
          {t('review_cancel', 'Cancel')}
        </button>
      </div>
    </div>
  );
};

// What Approve day did, card by card: now QUEUE, refused with the reason, or
// scheduled before.
export const ApproveDayReport: FC<{
  result: ApproveDayResult;
  posts: ReviewPost[];
  integrations?: ReviewIntegration[];
  onClose: () => void;
}> = ({ result, posts, integrations, onClose }) => {
  const t = useT();
  const line = (postId: string, date: string, note?: string) => {
    const post = posts.find((p) => p.postId === postId);
    return (
      <PostLine
        key={postId}
        post={post}
        integration={integrations?.find((p) => p.id === post?.integrationId)}
        date={date}
        note={note}
      />
    );
  };

  return (
    <div className="border border-newTableBorder rounded-[12px] p-[20px] mobile:p-[14px] flex flex-col gap-[14px]">
      <div className="flex items-center gap-[8px]">
        <div className="text-[16px] font-[600] flex-1">
          {t(
            'review_approve_day_result',
            '{{scheduled}} scheduled, {{refused}} refused',
            {
              scheduled: result.scheduled.length,
              refused: result.refused.length,
            }
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="h-[32px] px-[12px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor text-[14px]"
        >
          {t('review_close', 'Close')}
        </button>
      </div>
      {!!result.scheduled.length && (
        <div className="flex flex-col gap-[8px]">
          <div className="text-[13px] text-textItemBlur">
            {t('review_approve_day_queued', 'Scheduled (QUEUE):')}
          </div>
          <ul className="flex flex-col gap-[8px]">
            {result.scheduled.map((p) => line(p.postId, p.publishDate))}
          </ul>
        </div>
      )}
      {!!result.refused.length && (
        <div className="flex flex-col gap-[8px]">
          <div className="text-[13px] text-textItemBlur">
            {t('review_approve_day_refused', 'Refused, still drafts:')}
          </div>
          <ul className="flex flex-col gap-[8px]">
            {result.refused.map((p) => {
              const post = posts.find((c) => c.postId === p.postId);
              return line(
                p.postId,
                post?.plannedSlot || '',
                `${p.reason} (${p.state})`
              );
            })}
          </ul>
        </div>
      )}
      {!!result.alreadyScheduled.length && (
        <div className="flex flex-col gap-[8px]">
          <div className="text-[13px] text-textItemBlur">
            {t('review_approve_day_before', 'Scheduled before, unchanged:')}
          </div>
          <ul className="flex flex-col gap-[8px]">
            {result.alreadyScheduled.map((p) =>
              line(p.postId, p.publishDate, p.state)
            )}
          </ul>
        </div>
      )}
    </div>
  );
};
