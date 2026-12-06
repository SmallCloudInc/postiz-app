'use client';

import { DragEvent, FC, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskKbd } from '@gitroom/frontend/components/desk/ui/kbd';
import {
  DeskMenuItem,
  DeskMenuSeparator,
  DeskPopover,
} from '@gitroom/frontend/components/desk/ui/popover';
import { DESK_POST_DRAG } from '@gitroom/frontend/components/desk/write/desk.write.list';
import {
  ComposeSlot,
  ComposeView,
} from '@gitroom/frontend/components/desk/write/desk.write.data';
import {
  DESK_TIMEZONE,
  etDateOf,
  formatClock,
  formatDayTime,
  formatSlotTime,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';

// One row of the queue: a posting slot (free, his post, or a post from
// elsewhere on the channel), or a queued post at a time that isn't a slot
// (a typed time, or a slot that has started and is about to publish).
export interface QueueRow {
  // the post's id, or `slot:<UTC slot>` for a slot with no desk post
  key: string;
  // its ET day, as /compose/slots gives `date`
  date: string;
  // the slot, or the post's own time when it isn't in a slot
  at: Date;
  // the slot (UTC), when the row is one of the posting slots
  slot: string | null;
  post: ComposeView | null;
  // a post that wasn't written in the desk holds the slot
  taken: boolean;
}

// The slots and his queued posts as rows, in time order.
export const useQueueRows = (
  slots: ComposeSlot[] | undefined,
  queue: ComposeView[] | undefined
) =>
  useMemo(() => {
    const posts = queue || [];
    const placed = new Set<string>();
    const rows: QueueRow[] = (slots || []).map((slot) => {
      const time = new Date(slot.slot).getTime();
      const post =
        posts.find((p) => p.postId === slot.postId) ||
        posts.find((p) => !!p.slot && new Date(p.slot).getTime() === time) ||
        null;
      if (post) {
        placed.add(post.postId);
      }
      return {
        key: post ? post.postId : `slot:${slot.slot}`,
        date: slot.date,
        at: new Date(slot.slot),
        slot: slot.slot,
        post,
        taken: !slot.free && !post,
      };
    });
    for (const post of posts) {
      if (!placed.has(post.postId)) {
        const at = new Date(post.slot || post.publishDate);
        rows.push({ key: post.postId, date: etDateOf(at), at, slot: null, post, taken: false });
      }
    }
    return rows.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [slots, queue]);

// "2026-12-08" plus some days
export const addDays = (date: string, days: number) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

// "Today", "Tomorrow", else "Wednesday", next to "Sun Dec 6"
export const useDayLabel = () => {
  const t = useT();
  return (date: string) => {
    const today = etDateOf(new Date());
    const tomorrow = addDays(today, 1);
    const noon = new Date(`${date}T17:00:00Z`);
    const name =
      date === today
        ? t('desk_queue_today', 'Today')
        : date === tomorrow
        ? t('desk_queue_tomorrow', 'Tomorrow')
        : noon.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE, weekday: 'long' });
    const short = noon.toLocaleDateString('en-US', {
      timeZone: DESK_TIMEZONE,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    return { name, short: short.replace(',', '') };
  };
};

// the first line of a post, or what it holds when it has no text
export const firstLine = (post: ComposeView, imagePost: string) => {
  const first = post.parts[0];
  return first?.text.trim().split('\n')[0] || (first?.media.length ? imagePost : '');
};
export const mediaCount = (post: ComposeView) =>
  post.parts.reduce((n, p) => n + p.media.length, 0);

export interface QueueRowActions {
  open: (row: QueueRow) => void;
  write: (row: QueueRow) => void;
  top: (row: QueueRow) => void;
  next: (row: QueueRow) => void;
  move: (row: QueueRow) => void;
  unschedule: (row: QueueRow) => void;
  // a post dragged from the rail or another row, dropped on this row
  drop: (row: QueueRow, postId: string) => void;
}

// Drag and drop between rows and from the rail: what a row accepts.
export const useQueueDrop = (row: QueueRow, onDrop: (row: QueueRow, postId: string) => void) => {
  const [over, setOver] = useState(false);
  const accepts = !row.taken && (!row.post || row.post.state === 'QUEUE') && !row.post?.locked;
  return {
    over,
    props: accepts
      ? {
          onDragOver: (e: DragEvent) => {
            if (e.dataTransfer.types.includes(DESK_POST_DRAG)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setOver(true);
            }
          },
          onDragLeave: (e: DragEvent) => {
            // not when the pointer only moves onto the row's own children
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setOver(false);
            }
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            setOver(false);
            const postId = e.dataTransfer.getData(DESK_POST_DRAG);
            if (postId && postId !== row.post?.postId) {
              onDrop(row, postId);
            }
          },
        }
      : {},
  };
};

export const startPostDrag = (e: DragEvent, postId: string) => {
  e.dataTransfer.setData(DESK_POST_DRAG, postId);
  e.dataTransfer.effectAllowed = 'move';
};

// The Up next list (Paper "Queue — Up next"): the days ahead, one row per
// slot, his posts at their real (jittered) time.
export const DeskQueueList: FC<{
  rows: QueueRow[];
  selected: string | null;
  busy: string | null;
  onSelect: (key: string) => void;
  actions: QueueRowActions;
}> = ({ rows, selected, busy, onSelect, actions }) => {
  const t = useT();
  const dayLabel = useDayLabel();
  const days = useMemo(() => {
    const byDay: { date: string; rows: QueueRow[] }[] = [];
    for (const row of rows) {
      const last = byDay[byDay.length - 1];
      if (last?.date === row.date) {
        last.rows.push(row);
      } else {
        byDay.push({ date: row.date, rows: [row] });
      }
    }
    return byDay;
  }, [rows]);

  return (
    <div className="flex flex-col gap-[20px]" role="list" aria-label={t('desk_queue_up_next', 'Up next')}>
      {days.map((day) => {
        const { name, short } = dayLabel(day.date);
        return (
          <section key={day.date} aria-label={`${name} ${short}`} className="flex flex-col gap-[8px]">
            <h2 className="px-[4px] flex items-baseline gap-[8px]">
              <span className="text-[15px] font-[700] text-desk-text">{name}</span>
              <span className="text-[13px] font-[500] text-desk-muted">{short}</span>
            </h2>
            {day.rows.map((row) => (
              <DeskQueueRow
                key={row.key}
                row={row}
                selected={row.key === selected}
                busy={busy === row.key}
                onSelect={() => onSelect(row.key)}
                actions={actions}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
};

const DeskQueueRow: FC<{
  row: QueueRow;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
  actions: QueueRowActions;
}> = ({ row, selected, busy, onSelect, actions }) => {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const drop = useQueueDrop(row, actions.drop);
  useEffect(() => {
    if (selected && ref.current && !ref.current.contains(document.activeElement)) {
      ref.current.focus({ preventScroll: true });
      ref.current.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);
  const post = row.post;
  const ring = selected
    ? 'shadow-[0_0_0_2px_var(--desk-accent)]'
    : drop.over
    ? 'shadow-[0_0_0_2px_var(--desk-accent)] bg-desk-accent-soft'
    : '';

  if (!post) {
    // a free slot, faint, or a slot a post from elsewhere holds
    return (
      <div
        ref={ref}
        role="listitem"
        tabIndex={-1}
        data-queue-row={row.key}
        aria-label={
          row.taken
            ? t('desk_queue_taken_label', '{{time}}, taken by a post from Classic', { time: formatSlotTime(row.at) })
            : t('desk_queue_empty_label', '{{time}}, empty slot', { time: formatSlotTime(row.at) })
        }
        onClick={onSelect}
        {...drop.props}
        className={clsx(
          'group h-[44px] px-[12px] flex items-center gap-[12px] rounded-[10px] border border-dashed border-desk-border outline-none transition-colors',
          ring
        )}
      >
        <span aria-hidden="true" className="w-[14px] shrink-0" />
        <span className="w-[74px] shrink-0 whitespace-nowrap text-[13px] font-[500] text-desk-muted">
          {formatSlotTime(row.at)}
        </span>
        <span className="flex-1 min-w-0 truncate text-[13px] font-[500] text-desk-muted">
          {row.taken
            ? t('desk_queue_taken', 'Taken by a post from Classic')
            : t('desk_queue_empty', 'Empty slot · drop a draft here')}
        </span>
        {!row.taken && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              actions.write(row);
            }}
            className={clsx(
              'inline-flex items-center gap-[6px] text-[13px] font-[700] text-desk-accent hover:underline',
              !selected && 'opacity-0 group-hover:opacity-100 focus:opacity-100'
            )}
          >
            <DeskIcon name="write" size={14} />
            {t('desk_queue_write_for_slot', 'Write for this slot')}
            {selected && <DeskKbd keys={['enter']} />}
          </button>
        )}
      </div>
    );
  }

  const text = firstLine(post, t('desk_write_image_post', 'Image post'));
  const media = mediaCount(post);
  const publish = new Date(post.publishDate);
  const exact = !row.slot && post.slot && new Date(post.slot).getTime() === publish.getTime();
  return (
    <div
      ref={ref}
      role="listitem"
      tabIndex={-1}
      data-queue-row={row.key}
      aria-label={`${formatDayTime(publish)}: ${text}`}
      aria-busy={busy || undefined}
      onClick={onSelect}
      onDoubleClick={() => actions.open(row)}
      {...drop.props}
      className={clsx(
        'group min-h-[58px] px-[12px] py-[10px] flex items-center gap-[12px] rounded-[10px] bg-desk-bg outline-none transition-[box-shadow,opacity]',
        'shadow-[0_0_0_1px_var(--desk-border)]',
        ring,
        busy && 'opacity-60'
      )}
    >
      <span
        draggable={!post.locked}
        onDragStart={(e) => startPostDrag(e, post.postId)}
        aria-hidden="true"
        title={t('desk_queue_drag', 'Drag to another slot or post')}
        className={clsx('text-desk-muted', post.locked ? 'opacity-30' : 'cursor-grab active:cursor-grabbing')}
      >
        <DeskIcon name="grip" size={14} />
      </span>
      <span className="w-[74px] shrink-0 flex flex-col whitespace-nowrap">
        <span className="text-[14px] font-[700] text-desk-text">{formatSlotTime(publish)}</span>
        <span className="text-[12px] font-[500] text-desk-muted">
          {exact
            ? t('desk_queue_exact', 'exact time')
            : t('desk_queue_slot', 'slot {{time}}', { time: formatClock(new Date(post.slot || row.at)) })}
        </span>
      </span>
      <span className="flex-1 min-w-0 text-[14px] leading-[20px] font-[500] text-desk-text line-clamp-2 break-words">
        {text}
      </span>
      <span className="flex items-center gap-[6px] shrink-0">
        {post.locked && <DeskBadge tone="accent">{t('desk_queue_publishing', 'Publishing')}</DeskBadge>}
        {!!media && (
          <DeskBadge>
            <DeskIcon name="media" size={12} />
            <span>
              {media}
              <span className="sr-only"> {t('desk_queue_media', 'media')}</span>
            </span>
          </DeskBadge>
        )}
        {post.parts.length > 1 && (
          <DeskBadge>
            {t('desk_write_thread_label', 'Thread')} · {post.parts.length}
          </DeskBadge>
        )}
      </span>
      <DeskQueueRowMenu row={row} actions={actions} />
    </div>
  );
};

// The row's ⋯ menu: every action, with its key.
const DeskQueueRowMenu: FC<{ row: QueueRow; actions: QueueRowActions }> = ({ row, actions }) => {
  const t = useT();
  const locked = !!row.post?.locked;
  return (
    <DeskPopover
      role="menu"
      align="end"
      trigger={(props) => (
        <DeskIconButton
          {...props}
          size="sm"
          icon="more"
          label={t('desk_queue_actions', 'Post actions')}
          onClick={(e) => {
            e.stopPropagation();
            props.onClick();
          }}
        />
      )}
    >
      <DeskMenuItem onSelect={() => actions.open(row)} trailing={<DeskKbd keys={['enter']} />}>
        {t('desk_queue_open', 'Open in Write')}
      </DeskMenuItem>
      {!locked && (
        <>
          <DeskMenuSeparator />
          <DeskMenuItem onSelect={() => actions.top(row)} trailing={<DeskKbd keys={['t']} />}>
            {t('desk_queue_top', 'Move to top')}
          </DeskMenuItem>
          <DeskMenuItem onSelect={() => actions.next(row)} trailing={<DeskKbd keys={['n']} />}>
            {t('desk_queue_next', 'Next free slot')}
          </DeskMenuItem>
          <DeskMenuItem onSelect={() => actions.move(row)} trailing={<DeskKbd keys={['m']} />}>
            {t('desk_queue_move', 'Move to a slot…')}
          </DeskMenuItem>
          <DeskMenuSeparator />
          <DeskMenuItem onSelect={() => actions.unschedule(row)} danger trailing={<DeskKbd keys={['u']} />}>
            {t('desk_queue_unschedule', 'Unschedule')}
          </DeskMenuItem>
        </>
      )}
    </DeskPopover>
  );
};
