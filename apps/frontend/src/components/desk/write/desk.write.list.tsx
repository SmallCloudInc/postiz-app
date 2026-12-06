'use client';

import { FC, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import dayjs from 'dayjs';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskTabs } from '@gitroom/frontend/components/desk/ui/tabs';
import { DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import {
  ComposeView,
  useComposeDrafts,
  useComposeQueue,
} from '@gitroom/frontend/components/desk/write/desk.write.data';
import { formatDayTime } from '@gitroom/frontend/components/desk/write/desk.write.schedule';

type ListTab = 'drafts' | 'scheduled';

// What a post dragged from the rail carries: its id. Queue's slots take it.
export const DESK_POST_DRAG = 'application/x-desk-post';

// Write's rail: his drafts and his queued posts, newest draft first. A post
// opens at /write?draft=<postId>. On Queue (`draggable`), a post can be
// dragged onto a slot.
export const DeskWriteList: FC<{ current: string | null; draggable?: boolean }> = ({
  current,
  draggable,
}) => {
  const t = useT();
  const [tab, setTab] = useState<ListTab>('drafts');
  const drafts = useComposeDrafts();
  const queue = useComposeQueue();
  const list = tab === 'drafts' ? drafts : queue;
  const posts =
    tab === 'drafts'
      ? [...(drafts.data?.posts || [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      : queue.data?.posts || [];

  return (
    <div className="flex flex-col gap-[6px] pt-[12px]">
      <DeskTabs<ListTab>
        variant="segmented"
        label={t('desk_write_posts', 'Your posts')}
        value={tab}
        onChange={setTab}
        items={[
          { value: 'drafts', label: t('desk_write_drafts', 'Drafts') },
          { value: 'scheduled', label: t('desk_write_scheduled', 'Scheduled') },
        ]}
      />
      {draggable ? (
        <p className="px-[10px] pt-[4px] text-[12px] font-[500] text-desk-muted">
          {t('desk_queue_drag_hint', 'Drag a post onto a slot')}
        </p>
      ) : (
        <Link
          href="/write"
          className="h-[32px] px-[10px] flex items-center gap-[8px] rounded-[8px] text-[13px] font-[600] text-desk-text hover:bg-desk-subtle"
        >
          <DeskIcon name="plus" size={14} />
          <span className="flex-1">{t('desk_new_draft', 'New draft')}</span>
          <span className="text-[12px] font-[600] text-desk-muted">N</span>
        </Link>
      )}
      {list.isLoading && !list.data ? (
        <DeskSkeleton lines={4} className="px-[10px] py-[8px]" />
      ) : list.error ? (
        <p className="px-[10px] text-[12px] font-[600] text-desk-danger">
          {t('desk_write_list_error', 'Couldn’t load these: {{message}}', { message: list.error.message })}
        </p>
      ) : !posts.length ? (
        <p className="px-[10px] py-[6px] text-[12px] font-[500] text-desk-muted">
          {tab === 'drafts'
            ? t('desk_write_no_drafts', 'No drafts yet.')
            : t('desk_write_no_scheduled', 'Nothing scheduled.')}
        </p>
      ) : (
        <ul className="flex flex-col gap-[2px]">
          {posts.map((post) => (
            <li key={post.postId}>
              <DeskWriteListItem post={post} active={post.postId === current} draggable={draggable} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const DeskWriteListItem: FC<{ post: ComposeView; active: boolean; draggable?: boolean }> = ({
  post,
  active,
  draggable,
}) => {
  const t = useT();
  const first = post.parts[0];
  const text = first?.text.trim() || (first?.media.length ? t('desk_write_image_post', 'Image post') : '');
  const meta = [
    post.parts.length > 1 ? `${t('desk_write_thread_label', 'Thread')} · ${post.parts.length}` : '',
    post.state === 'QUEUE' && post.slot
      ? `${formatDayTime(new Date(post.slot))} ET`
      : dayjs(post.updatedAt).fromNow(),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Link
      href={`/write?draft=${encodeURIComponent(post.postId)}`}
      aria-current={active ? 'page' : undefined}
      draggable={draggable}
      onDragStart={
        draggable
          ? (e) => {
              e.dataTransfer.setData(DESK_POST_DRAG, post.postId);
              e.dataTransfer.effectAllowed = 'move';
            }
          : undefined
      }
      className={clsx(
        'block px-[10px] py-[8px] rounded-[8px]',
        draggable && 'cursor-grab active:cursor-grabbing',
        active
          ? 'bg-desk-bg shadow-[inset_2px_0_0_var(--desk-accent),0_0_0_1px_var(--desk-border)]'
          : 'hover:bg-desk-subtle'
      )}
    >
      <span className="block text-[13px] leading-[18px] font-[600] text-desk-text line-clamp-3 break-words">
        {text}
      </span>
      <span className="block pt-[2px] text-[12px] font-[500] text-desk-muted">{meta}</span>
    </Link>
  );
};
