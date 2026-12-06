'use client';

import { FC, useMemo } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  addDays,
  firstLine,
  QueueRow,
  QueueRowActions,
  startPostDrag,
  useQueueDrop,
} from '@gitroom/frontend/components/desk/queue/desk.queue.list';
import {
  DESK_TIMEZONE,
  etDateOf,
  formatClock,
  formatSlotTime,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';

// how many weeks the pager reaches: the slots read cover 28 days
export const QUEUE_WEEKS = 4;

// the ET Sunday of the week `offset` weeks from this one
export const weekStart = (offset: number) => {
  const today = etDateOf(new Date());
  const [y, m, d] = today.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(today, offset * 7 - weekday);
};
// "December 6"
export const formatWeekOf = (sunday: string) =>
  new Date(`${sunday}T17:00:00Z`).toLocaleDateString('en-US', {
    timeZone: DESK_TIMEZONE,
    month: 'long',
    day: 'numeric',
  });

// The Week grid (Paper "Queue — Week grid"): Sunday to Saturday, each slot a
// quiet dashed placeholder, his posts with a one-line preview and their
// real time. Drag a post from the rail onto a slot, or between slots.
export const DeskQueueWeek: FC<{
  rows: QueueRow[];
  sunday: string;
  busy: string | null;
  actions: QueueRowActions;
}> = ({ rows, sunday, busy, actions }) => {
  const t = useT();
  const today = etDateOf(new Date());
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const date = addDays(sunday, i);
        return { date, rows: rows.filter((r) => r.date === date) };
      }),
    [rows, sunday]
  );
  const slotRows = days.flatMap((d) => d.rows.filter((r) => r.slot));
  const filled = slotRows.filter((r) => r.post || r.taken).length;

  return (
    <div className="flex flex-col gap-[12px]">
      <div className="overflow-x-auto rounded-[12px] shadow-[0_0_0_1px_var(--desk-border)]">
        <div className="grid grid-cols-7 min-w-[840px]">
          {days.map(({ date, rows: dayRows }, i) => {
            const noon = new Date(`${date}T17:00:00Z`);
            const weekday = noon.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE, weekday: 'short' });
            const day = noon.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE, day: 'numeric' });
            const isToday = date === today;
            return (
              <section
                key={date}
                aria-label={noon.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE, weekday: 'long', month: 'long', day: 'numeric' })}
                className={clsx('min-h-[300px] p-[8px] flex flex-col gap-[6px]', i && 'border-s border-desk-border')}
              >
                <h2 className="h-[24px] px-[4px] flex items-center gap-[6px] text-[12px] font-[700] uppercase tracking-[0.04em] text-desk-muted">
                  {weekday}
                  {isToday ? (
                    <span className="px-[7px] py-[1px] rounded-full bg-desk-accent text-desk-on-accent normal-case tracking-normal">
                      {noon.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE, month: 'short', day: 'numeric' })}
                      <span className="sr-only"> ({t('desk_queue_today', 'Today')})</span>
                    </span>
                  ) : (
                    <span className="text-desk-text">{day}</span>
                  )}
                </h2>
                {dayRows.map((row) => (
                  <DeskQueueCell key={row.key} row={row} busy={busy === row.key} actions={actions} />
                ))}
              </section>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-[12px] text-[13px] font-[500] text-desk-muted">
        <span>{t('desk_queue_week_note', 'Slots are ET. Each post goes out 3 to 18 minutes after its slot.')}</span>
        <span className="ms-auto">
          {t('desk_queue_filled', '{{filled}} of {{count}} slots filled', { filled, count: slotRows.length })}
        </span>
      </div>
    </div>
  );
};

const DeskQueueCell: FC<{ row: QueueRow; busy: boolean; actions: QueueRowActions }> = ({ row, busy, actions }) => {
  const t = useT();
  const drop = useQueueDrop(row, actions.drop);
  const post = row.post;
  if (!post) {
    const time = formatSlotTime(row.at);
    return (
      <button
        type="button"
        disabled={row.taken}
        data-queue-cell={row.key}
        onClick={() => actions.write(row)}
        aria-label={
          row.taken
            ? t('desk_queue_taken_label', '{{time}}, taken by a post from Classic', { time })
            : t('desk_queue_write_for_slot_at', 'Write for the {{time}} slot', { time })
        }
        {...drop.props}
        className={clsx(
          'h-[28px] px-[8px] flex items-center rounded-[6px] border border-dashed text-[12px] font-[500] text-start transition-colors',
          drop.over
            ? 'border-desk-accent bg-desk-accent-soft text-desk-accent'
            : 'border-desk-border text-desk-muted hover:bg-desk-surface hover:text-desk-text',
          row.taken && 'bg-desk-subtle cursor-default hover:bg-desk-subtle'
        )}
      >
        {time}
        {row.taken && <span className="ms-auto">{t('desk_write_taken', 'Taken')}</span>}
      </button>
    );
  }
  const publish = new Date(post.publishDate);
  const text = firstLine(post, t('desk_write_image_post', 'Image post'));
  // the drag starts on a div: Firefox doesn't drag a <button>
  return (
    <div
      draggable={!post.locked}
      data-queue-cell={row.key}
      onDragStart={(e) => startPostDrag(e, post.postId)}
      aria-busy={busy || undefined}
      {...drop.props}
      className={clsx(
        'rounded-[6px] bg-desk-accent-soft shadow-[inset_2px_0_0_var(--desk-accent)] transition-[box-shadow,opacity]',
        drop.over && 'shadow-[inset_2px_0_0_var(--desk-accent),0_0_0_2px_var(--desk-accent)]',
        !post.locked && 'cursor-grab active:cursor-grabbing',
        busy && 'opacity-60'
      )}
    >
      <button
        type="button"
        onClick={() => actions.open(row)}
        aria-label={`${formatSlotTime(publish)}: ${text}`}
        className="w-full px-[8px] py-[5px] flex flex-col gap-[1px] text-start rounded-[6px]"
      >
        <span className="text-[11px] font-[700] text-desk-accent">
          {formatClock(publish)}
          {row.slot ? ` · ${t('desk_queue_slot', 'slot {{time}}', { time: formatSlotTime(row.at) })}` : ''}
        </span>
        <span className="text-[12px] leading-[16px] font-[600] text-desk-text line-clamp-2 break-words">{text}</span>
      </button>
    </div>
  );
};
