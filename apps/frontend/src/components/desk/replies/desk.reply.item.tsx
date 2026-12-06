'use client';

import { FC, RefObject, useEffect, useRef } from 'react';
import clsx from 'clsx';
import { countLength } from '@gitroom/helpers/utils/count.length';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskAutosizeTextarea } from '@gitroom/frontend/components/desk/ui/autosize.textarea';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { keyLabel } from '@gitroom/frontend/components/desk/ui/kbd';
import {
  DeskCharacterRing,
  partLimit,
} from '@gitroom/frontend/components/desk/write/desk.write.composer';
import { formatDayTime } from '@gitroom/frontend/components/desk/write/desk.write.schedule';

// a thread as GET /replies returns it, with his reply once there is one
export interface ReplyItem {
  id: string;
  status: 'new' | 'used' | 'dismissed';
  usedPostId: string | null;
  threadUrl: string;
  targetPostId: string;
  authorHandle: string;
  authorFollowers?: number;
  replyCount?: number;
  whyFits: string;
  pointer: string;
  postedAt: string | null;
  reply: {
    postId: string;
    text: string;
    state: 'DRAFT' | 'QUEUE' | 'PUBLISHED' | 'ERROR';
    publishDate: string;
    releaseURL: string | null;
  } | null;
}

// a reply that has a post but didn't go out
const failed = (item: ReplyItem) =>
  item.status === 'used' &&
  !!item.usedPostId &&
  (!item.reply || ['DRAFT', 'ERROR'].includes(item.reply.state));

// still his to answer: new, or its reply failed
export const isOpenReply = (item: ReplyItem) => item.status === 'new' || failed(item);

const compact = (value: number) =>
  new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
// "12m", "3h", "2d"
const formatAge = (postedAt: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(postedAt).getTime()) / 60000));
  return minutes < 60
    ? `${minutes}m`
    : minutes < 48 * 60
    ? `${Math.floor(minutes / 60)}h`
    : `${Math.floor(minutes / 1440)}d`;
};

export const DeskReplyItem: FC<{
  item: ReplyItem;
  selected: boolean;
  text: string;
  busy: boolean;
  handle: string;
  boxRef?: RefObject<HTMLTextAreaElement | null>;
  onSelect: () => void;
  onText: (text: string) => void;
  onSend: () => void;
  onLater: () => void;
  onDismiss: () => void;
  onCancel: () => void;
  onReopen: () => void;
}> = ({
  item,
  selected,
  text,
  busy,
  handle,
  boxRef,
  onSelect,
  onText,
  onSend,
  onLater,
  onDismiss,
  onCancel,
  onReopen,
}) => {
  const t = useT();
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) {
      row.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);

  const { reply } = item;
  const meta = [
    item.authorFollowers !== undefined &&
      t('desk_replies_followers', '{{count}} followers', { count: compact(item.authorFollowers) as any }),
    item.replyCount !== undefined &&
      t('desk_replies_reply_count', '{{count}} replies', { count: compact(item.replyCount) as any }),
    item.postedAt && t('desk_replies_age', '{{age}} old', { age: formatAge(item.postedAt) }),
  ].filter(Boolean);

  return (
    <li
      ref={row}
      data-reply-item={item.id}
      aria-current={selected || undefined}
      onClick={onSelect}
      onFocus={onSelect}
      className={clsx(
        'flex gap-[12px] p-[12px] rounded-[12px]',
        selected
          ? 'bg-desk-surface shadow-[inset_0_0_0_1px_var(--desk-border)]'
          : 'cursor-pointer hover:bg-desk-surface'
      )}
    >
      <DeskAvatar name={item.authorHandle} size={32} />
      <div className="flex-1 min-w-0 flex flex-col gap-[6px]">
        <div className="flex flex-wrap items-center gap-x-[6px] text-[13px]">
          <span className="font-[700] text-desk-text">@{item.authorHandle}</span>
          {!!meta.length && <span className="font-[500] text-desk-muted">· {meta.join(' · ')}</span>}
          <a
            href={item.threadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ms-auto inline-flex items-center gap-[4px] font-[600] text-desk-accent hover:underline"
          >
            {t('desk_replies_thread', 'Open thread')}
            <DeskIcon name="external" size={12} />
          </a>
        </div>
        <p className="text-[14px] leading-[21px] font-[600] text-desk-text break-words">{item.pointer}</p>
        <p className="text-[13px] leading-[19px] font-[500] text-desk-muted break-words">
          {t('desk_replies_why', 'Why it fits:')} {item.whyFits}
        </p>

        {item.status === 'new' && selected && (
          <div className="mt-[4px] rounded-[10px] bg-desk-bg px-[12px] py-[10px] shadow-[inset_0_0_0_1px_var(--desk-border)] focus-within:shadow-[inset_0_0_0_1px_var(--desk-accent),0_0_0_3px_var(--desk-accent-soft)]">
            <DeskAutosizeTextarea
              ref={boxRef}
              minRows={2}
              value={text}
              aria-label={t('desk_replies_box', 'Your reply to @{{handle}}', { handle: item.authorHandle })}
              placeholder={t('desk_replies_write', 'Write your reply')}
              className="!p-0 !shadow-none !rounded-none outline-none"
              onChange={(e) => onText(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
            />
            <div className="mt-[8px] flex flex-wrap items-center gap-[8px]">
              <DeskCharacterRing used={countLength('x', text)} limit={partLimit(1, '')} />
              {!!handle && (
                <span className="text-[12px] font-[600] text-desk-muted">
                  {t('desk_replies_as', 'Replying as {{handle}}', { handle })}
                </span>
              )}
              <span className="ms-auto flex gap-[8px]">
                <DeskButton variant="ghost" disabled={busy} onClick={onDismiss}>
                  {t('desk_replies_dismiss', 'Dismiss')}
                </DeskButton>
                <DeskButton disabled={busy || !text.trim()} onClick={onLater}>
                  {t('desk_replies_later', 'Later')}
                </DeskButton>
                <DeskButton variant="primary" disabled={busy || !text.trim()} onClick={onSend}>
                  {t('desk_replies_send_now', 'Send now')} {keyLabel('mod')}
                  {keyLabel('enter')}
                </DeskButton>
              </span>
            </div>
          </div>
        )}

        {item.status !== 'new' && (
          <div className="mt-[2px] flex flex-col gap-[8px]">
            {reply && (
              <p className="whitespace-pre-wrap break-words border-s-2 border-desk-border ps-[10px] text-[14px] leading-[21px] font-[500] text-desk-text">
                {reply.text}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-[8px] text-[13px] font-[500] text-desk-muted">
              {item.status === 'dismissed' ? (
                <DeskBadge>{t('desk_replies_dismissed', 'Dismissed')}</DeskBadge>
              ) : failed(item) ? (
                <>
                  <DeskBadge tone="danger">{t('desk_replies_failed', 'Not confirmed')}</DeskBadge>
                  {t('desk_replies_failed_text', 'It didn’t post as far as we know. Check the thread before you try again.')}
                </>
              ) : reply?.state === 'PUBLISHED' ? (
                <>
                  <DeskBadge tone="success">{t('desk_replies_sent', 'Sent')}</DeskBadge>
                  {formatDayTime(new Date(reply.publishDate))} ET
                  {reply.releaseURL && (
                    <a
                      href={reply.releaseURL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-[4px] font-[600] text-desk-accent hover:underline"
                    >
                      {t('desk_replies_view_reply', 'View your reply')}
                      <DeskIcon name="external" size={12} />
                    </a>
                  )}
                </>
              ) : reply && new Date(reply.publishDate).getTime() > Date.now() ? (
                <>
                  <DeskBadge tone="accent">{t('desk_replies_scheduled_badge', 'Scheduled')}</DeskBadge>
                  {formatDayTime(new Date(reply.publishDate))} ET
                  <DeskButton size="sm" disabled={busy} onClick={onCancel}>
                    {t('desk_replies_cancel', 'Cancel reply')}
                  </DeskButton>
                </>
              ) : reply ? (
                <DeskBadge tone="accent">{t('desk_replies_sending_badge', 'Sending…')}</DeskBadge>
              ) : (
                <DeskBadge>{t('desk_replies_used', 'Marked as used')}</DeskBadge>
              )}
              {(item.status === 'dismissed' || !reply || failed(item)) && (
                <DeskButton size="sm" disabled={busy} onClick={onReopen}>
                  {failed(item) ? t('desk_replies_retry', 'Try again') : t('desk_replies_reopen', 'Reopen')}
                </DeskButton>
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  );
};
