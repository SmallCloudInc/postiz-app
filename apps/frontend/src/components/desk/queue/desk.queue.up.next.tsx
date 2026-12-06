'use client';

import { FC } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { useComposeQueue } from '@gitroom/frontend/components/desk/write/desk.write.data';
import {
  DESK_TIMEZONE,
  formatSlotTime,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import { firstLine } from '@gitroom/frontend/components/desk/queue/desk.queue.list';

const SHOWN = 3;

// Write's side panel: the next few queued posts, compact, with a link to
// the Queue.
export const DeskQueueUpNext: FC<{ current: string | null }> = ({ current }) => {
  const t = useT();
  const { data, isLoading } = useComposeQueue();
  const posts = data?.posts || [];
  return (
    <section aria-label={t('desk_queue_up_next', 'Up next')} className="flex flex-col gap-[8px]">
      <div className="flex items-center">
        <h2 className="text-[12px] font-[700] uppercase tracking-[0.04em] text-desk-muted">
          {t('desk_queue_up_next', 'Up next')}
        </h2>
        <Link href="/queue" className="ms-auto text-[12px] font-[700] text-desk-accent hover:underline">
          {t('desk_queue_open_queue', 'Open queue')}
          {posts.length > SHOWN ? ` · ${posts.length}` : ''}
        </Link>
      </div>
      {isLoading && !data ? (
        <DeskSkeleton lines={3} />
      ) : !posts.length ? (
        <p className="text-[13px] font-[500] text-desk-muted">{t('desk_write_no_scheduled', 'Nothing scheduled.')}</p>
      ) : (
        <ol className="flex flex-col rounded-[10px] bg-desk-bg shadow-[0_0_0_1px_var(--desk-border)]">
          {posts.slice(0, SHOWN).map((post, i) => {
            const at = new Date(post.publishDate);
            return (
              <li key={post.postId} className={clsx(i && 'border-t border-desk-border')}>
                <Link
                  href={`/write?draft=${encodeURIComponent(post.postId)}`}
                  aria-current={post.postId === current ? 'page' : undefined}
                  className={clsx(
                    'px-[12px] py-[8px] flex items-baseline gap-[10px] hover:bg-desk-surface',
                    post.postId === current && 'bg-desk-accent-soft'
                  )}
                >
                  <span className="shrink-0 whitespace-nowrap text-[12px] font-[700] text-desk-text">
                    {at.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE, weekday: 'short' })} {formatSlotTime(at)}
                  </span>
                  <span className="flex-1 min-w-0 truncate text-[13px] font-[500] text-desk-text">
                    {firstLine(post, t('desk_write_image_post', 'Image post'))}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};
