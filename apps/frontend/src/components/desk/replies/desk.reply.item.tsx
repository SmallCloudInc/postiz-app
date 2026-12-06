'use client';

import { FC, RefObject, useCallback, useEffect, useRef } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { PostEmbed, SourcePost } from '@gitroom/frontend/components/desk/ui/post.embed';
import { DeskReplyBox } from '@gitroom/frontend/components/desk/replies/desk.reply.box';
import { formatDayTime } from '@gitroom/frontend/components/desk/write/desk.write.schedule';

// a thread as GET /replies returns it, with his reply once there is one
export interface ReplyItem {
  id: string;
  // post: an idea he answered from Research (SMA-103)
  kind: 'post' | 'reply';
  date: string;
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

// The post an open thread starts from, null when it can't be read. The
// backend keeps it for a day. The 8 seconds keep a stuck request from
// leaving the card loading.
const useReplyPost = (id: string | null) => {
  const fetch = useFetch();
  const load = useCallback(
    async (path: string) => {
      const res = await fetch(path, { signal: AbortSignal.timeout(8000) });
      return res.ok ? (await res.json()).post : null;
    },
    [fetch]
  );
  const { data, error } = useSWR<SourcePost | null>(
    id ? `/replies/${encodeURIComponent(id)}/post` : null,
    load,
    { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false }
  );
  return error ? null : data;
};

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
  const open = isOpenReply(item);
  const post = useReplyPost(open ? item.id : null);
  const meta = [
    item.authorFollowers !== undefined &&
      t('desk_replies_followers', '{{count}} followers', { count: compact(item.authorFollowers) as any }),
    // the post shows its own, newer count
    post?.replies === undefined &&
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
      {!open && <DeskAvatar name={item.authorHandle} size={32} />}
      <div className="flex-1 min-w-0 flex flex-col gap-[6px]">
        {open ? (
          <>
            <PostEmbed post={post} postId={item.targetPostId} url={item.threadUrl} handle={item.authorHandle} />
            {!!meta.length && (
              <p className="mt-[2px] text-[13px] font-[500] text-desk-muted">{meta.join(' · ')}</p>
            )}
          </>
        ) : (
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
        )}
        <p className="text-[14px] leading-[21px] font-[600] text-desk-text break-words">{item.pointer}</p>
        <p className="text-[13px] leading-[19px] font-[500] text-desk-muted break-words">
          {t('desk_replies_why', 'Why it fits:')} {item.whyFits}
        </p>

        {item.status === 'new' && selected && (
          <DeskReplyBox
            author={item.authorHandle}
            text={text}
            busy={busy}
            handle={handle}
            boxRef={boxRef}
            onText={onText}
            onSend={onSend}
            onLater={onLater}
            onLeave={onDismiss}
            leaveLabel={t('desk_replies_dismiss', 'Dismiss')}
          />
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
