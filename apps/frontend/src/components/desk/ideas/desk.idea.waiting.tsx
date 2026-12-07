'use client';

import { FC } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import {
  IdeaRequest,
  isUnanswered,
  useWaitingClock,
} from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';

// An open request: what Grok Bot is doing, what he asked for and since when,
// and after 15 minutes "No answer yet" with Try again
export const DeskIdeaWaiting: FC<{
  request: IdeaRequest;
  title: string;
  detail?: string | null;
  busy: boolean;
  onCancel: () => void;
  onRetry: () => void;
}> = ({ request, title, detail, busy, onCancel, onRetry }) => {
  const t = useT();
  useWaitingClock(true);
  const minutes = Math.floor((Date.now() - new Date(request.requestedAt).getTime()) / 60000);
  const unanswered = isUnanswered(request);
  return (
    <div
      className={clsx(
        'px-[14px] py-[12px] flex flex-col gap-[4px] rounded-[10px]',
        unanswered ? 'bg-desk-warning-soft' : 'bg-desk-accent-soft'
      )}
    >
      <div className="flex items-center gap-[12px]">
        {!unanswered && (
          <span
            aria-hidden="true"
            className="w-[18px] h-[18px] shrink-0 rounded-full border-[2.5px] border-[#c5d0fb] border-t-desk-accent animate-spin"
          />
        )}
        <p role="status" className="flex-1 min-w-0 text-[14px] leading-[20px] font-[700] text-desk-text">
          {unanswered ? t('desk_ideas_no_answer', 'No answer yet') : title}
        </p>
        {unanswered && (
          <DeskButton size="sm" loading={busy} onClick={onRetry}>
            {t('desk_idea_retry', 'Try again')}
          </DeskButton>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="px-[4px] py-[2px] rounded-[6px] text-[13px] font-[700] text-desk-accent hover:underline"
        >
          {t('desk_cancel', 'Cancel')}
        </button>
      </div>
      <div className={clsx('flex flex-col gap-[4px]', !unanswered && 'ps-[30px]')}>
        {!!detail && (
          <p
            title={detail}
            className="text-[13px] leading-[19px] font-[500] text-desk-muted line-clamp-2 break-words"
          >
            {detail}
          </p>
        )}
        <p className="text-[12px] leading-[16px] font-[500] text-desk-muted">
          {unanswered
            ? t('desk_idea_no_answer_hint', 'Asked {{count}} min ago. It can still arrive.', { count: minutes })
            : minutes < 1
            ? t('desk_idea_asked_now', 'Asked just now. You can leave this page.')
            : t('desk_idea_asked', 'Asked {{count}} min ago. You can leave this page.', { count: minutes })}
        </p>
      </div>
    </div>
  );
};
