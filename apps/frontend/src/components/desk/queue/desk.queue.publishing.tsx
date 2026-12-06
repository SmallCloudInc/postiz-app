'use client';

import { FC, useCallback, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskBadge, DeskBadgeTone } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import {
  PublishingView,
  readError,
  useComposeRefresh,
} from '@gitroom/frontend/components/desk/write/desk.write.data';
import { formatSlotTime } from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import { firstLine } from '@gitroom/frontend/components/desk/queue/desk.queue.list';

const tones: Record<PublishingView['status'], DeskBadgeTone> = {
  queued: 'neutral',
  sending: 'accent',
  posted: 'success',
  failed: 'danger',
};

// The top of Queue: the posts going out now, posted in the last hour, or
// failed, with their live status.
export const DeskQueuePublishing: FC<{ posts: PublishingView[] }> = ({ posts }) => {
  const t = useT();
  const fetch = useFetch();
  const toast = useDeskToast();
  const refresh = useComposeRefresh();
  const [retrying, setRetrying] = useState<PublishingView | null>(null);
  const [busy, setBusy] = useState(false);

  const retry = useCallback(async () => {
    if (!retrying) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/posts/${encodeURIComponent(retrying.postId)}/now`, { method: 'POST' });
      if (!res.ok) {
        toast.warning(await readError(res));
      }
      await refresh();
      setRetrying(null);
    } catch (e) {
      toast.warning((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [retrying, fetch, toast, refresh]);

  if (!posts.length) {
    return null;
  }
  const labels: Record<PublishingView['status'], string> = {
    queued: t('desk_publish_queued', 'Queued'),
    sending: t('desk_publish_sending', 'Sending…'),
    posted: t('desk_publish_posted', 'Posted'),
    failed: t('desk_queue_failed', 'Failed'),
  };
  const imagePost = t('desk_write_image_post', 'Image post');
  return (
    <section aria-label={t('desk_queue_publishing', 'Publishing')} className="mb-[20px] flex flex-col gap-[8px]">
      <h2 className="px-[4px] text-[15px] font-[700] text-desk-text">{t('desk_queue_publishing', 'Publishing')}</h2>
      {posts.map((post) => (
        <div
          key={post.postId}
          data-queue-publishing={post.postId}
          className="min-h-[58px] px-[12px] py-[10px] flex items-center gap-[12px] rounded-[10px] bg-desk-bg shadow-[0_0_0_1px_var(--desk-border)]"
        >
          <span className="w-[74px] shrink-0 whitespace-nowrap text-[14px] font-[700] text-desk-text">
            {formatSlotTime(new Date(post.publishDate))}
          </span>
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="text-[14px] leading-[20px] font-[500] text-desk-text line-clamp-2 break-words">
              {firstLine(post, imagePost)}
            </span>
            {post.status === 'failed' && (
              <span className="text-[12px] font-[500] text-desk-danger break-words">
                {post.releaseURL
                  ? t('desk_queue_failed_partly', 'Part of it is on X.')
                  : ''}{' '}
                {post.error || t('desk_queue_failed_unknown', 'X didn’t confirm this post.')}
              </span>
            )}
          </span>
          <span role="status">
            <DeskBadge tone={tones[post.status]}>{labels[post.status]}</DeskBadge>
          </span>
          {!!post.releaseURL && (
            <a
              href={post.releaseURL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-[4px] shrink-0 text-[13px] font-[700] text-desk-accent hover:underline"
            >
              {t('desk_write_view_on_x', 'View on X')}
              <DeskIcon name="external" size={14} />
            </a>
          )}
          {/* with a part of it on X, a retry would post that part twice */}
          {post.status === 'failed' && !post.releaseURL && (
            <DeskButton size="sm" onClick={() => setRetrying(post)}>
              {t('desk_queue_retry', 'Retry')}
            </DeskButton>
          )}
        </div>
      ))}
      <DeskDialog
        open={!!retrying}
        onClose={() => setRetrying(null)}
        role="alertdialog"
        title={t('desk_queue_retry_title', 'Post it again?')}
        description={t(
          'desk_queue_retry_text',
          'It goes out right away. Check your X profile first: if the post is already there, this posts it twice.'
        )}
        footer={
          <>
            <DeskButton onClick={() => setRetrying(null)}>{t('desk_cancel', 'Cancel')}</DeskButton>
            <DeskButton variant="primary" data-desk-autofocus loading={busy} onClick={retry}>
              {t('desk_queue_retry', 'Retry')}
            </DeskButton>
          </>
        }
      >
        <p className="text-[14px] font-[500] text-desk-text line-clamp-2">{retrying ? firstLine(retrying, imagePost) : ''}</p>
      </DeskDialog>
    </section>
  );
};
