'use client';

import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dayjs from 'dayjs';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import {
  useDeskShortcut,
  useDeskShortcutScope,
} from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';
import { DeskTabs } from '@gitroom/frontend/components/desk/ui/tabs';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskEmptyState, DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { DeskWriteList } from '@gitroom/frontend/components/desk/write/desk.write.list';
import {
  ComposeView,
  readError,
  useComposePublishing,
  useComposeQueue,
  useComposeRefresh,
  useComposeSlots,
} from '@gitroom/frontend/components/desk/write/desk.write.data';
import {
  formatClock,
  formatDayTime,
  formatSlotTime,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import {
  DeskQueueList,
  firstLine,
  QueueRow,
  QueueRowActions,
  useDayLabel,
  useQueueRows,
} from '@gitroom/frontend/components/desk/queue/desk.queue.list';
import { DeskQueuePublishing } from '@gitroom/frontend/components/desk/queue/desk.queue.publishing';
import {
  DeskQueueWeek,
  formatWeekOf,
  QUEUE_WEEKS,
  weekStart,
} from '@gitroom/frontend/components/desk/queue/desk.queue.week';

type QueueView = 'list' | 'week';

// the slots the Queue reads: four weeks, for the week grid's pager
const QUEUE_DAYS = QUEUE_WEEKS * 7;
// Up next lists the days up to the last queued post, and at least this many
const LIST_MIN_DAYS = 2;

// "Mon 8:30 AM slot · posts ≈8:37", or the exact time of a typed one
const placedAt = (view: ComposeView) => {
  const publish = new Date(view.publishDate);
  if (!view.slot || new Date(view.slot).getTime() === publish.getTime()) {
    return `${formatDayTime(publish)} ET`;
  }
  return `${formatDayTime(new Date(view.slot))} slot · posts ≈${formatClock(publish)}`;
};

// /queue (SMA-83): what's queued, without a calendar. Up next lists the
// slots day by day; Week shows them Sunday to Saturday. Every action goes
// through the /compose routes (SMA-79) and the lists reload in place.
export const DeskQueue: FC = () => {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const view: QueueView = params.get('view') === 'week' ? 'week' : 'list';
  const fetch = useFetch();
  const toast = useDeskToast();
  const refresh = useComposeRefresh();
  const dayLabel = useDayLabel();
  useDeskShortcutScope('list', view === 'list');

  const slots = useComposeSlots(QUEUE_DAYS);
  const queue = useComposeQueue();
  // the queue as last read, for actions run later (a toast's Undo)
  const queueRef = useRef(queue.data);
  queueRef.current = queue.data;
  // posts going out are in Publishing at the top, not in the list
  const publishing = useComposePublishing();
  const waiting = useMemo(
    () =>
      queue.data?.posts.filter(
        (p) => !publishing.data?.posts.some((out) => out.postId === p.postId)
      ),
    [queue.data, publishing.data]
  );
  const allRows = useQueueRows(slots.data?.slots, waiting);

  const [extraDays, setExtraDays] = useState(0);
  const [week, setWeek] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // the action in flight, read by callbacks made before it started (Undo)
  const busyRef = useRef<string | null>(null);
  const [moving, setMoving] = useState<QueueRow | null>(null);
  // a reorder refused because the queue changed since it was read
  const [stale, setStale] = useState(false);

  // Up next: today, tomorrow and on to the last queued post's day
  const rows = useMemo(() => {
    const days = [...new Set(allRows.map((r) => r.date))];
    const lastPost = [...allRows].reverse().find((r) => r.post);
    const through = Math.max(
      LIST_MIN_DAYS,
      lastPost ? days.indexOf(lastPost.date) + 1 : 0
    ) + extraDays;
    const shown = new Set(days.slice(0, through));
    return allRows.filter((r) => shown.has(r.date));
  }, [allRows, extraDays]);
  const moreDays = rows.length < allRows.length;

  const current = rows.find((r) => r.key === selected) || null;
  useEffect(() => {
    if (rows.length && !current) {
      setSelected(rows[0].key);
    }
  }, [rows, current]);

  const setView = useCallback(
    (next: QueueView) => router.replace(next === 'week' ? '/queue?view=week' : '/queue', { scroll: false }),
    [router]
  );

  // runs one action on a post, then reloads every /compose read in place;
  // the selection stays on the post (or on `follow`, the row it leaves)
  const run = useCallback(
    async (
      key: string,
      action: () => Promise<Response>,
      done: (res: Response) => Promise<void> | void,
      follow = key
    ) => {
      if (busyRef.current) {
        return;
      }
      busyRef.current = key;
      setBusy(key);
      try {
        const res = await action();
        if (!res.ok) {
          const message = await readError(res);
          if (res.status === 422 && message.startsWith('The queue changed')) {
            setStale(true);
          } else {
            toast.warning(message);
          }
          return;
        }
        await done(res);
        await refresh();
        setSelected(follow);
      } catch (e) {
        toast.warning((e as Error).message);
      } finally {
        busyRef.current = null;
        setBusy(null);
      }
    },
    [refresh, toast]
  );

  const moveTo = useCallback(
    (postId: string, body: { slot: string } | { position: 'next' | 'top' }) => {
      const queued = queueRef.current?.posts.find((p) => p.postId === postId);
      const before = queued?.slot || null;
      return run(
        postId,
        () => fetch(`/compose/${encodeURIComponent(postId)}/slot`, { method: 'PUT', body: JSON.stringify(body) }),
        async (res) => {
          const view: ComposeView = await res.json();
          const when = placedAt(view);
          toast.success(
            before && view.slot && new Date(before).getTime() === new Date(view.slot).getTime()
              ? t('desk_queue_stayed', 'Already there · {{when}}', { when })
              : !queued
              ? t('desk_queue_queued', 'Queued · {{when}}', { when })
              : 'position' in body && body.position === 'top'
              ? t('desk_queue_moved_top', 'Top of the queue · {{when}}', { when })
              : t('desk_queue_moved', 'Moved · {{when}}', { when })
          );
        }
      );
    },
    [run, fetch, toast]
  );

  const reorder = useCallback(
    (postId: string, onto: string) => {
      const ids = (queue.data?.posts || []).map((p) => p.postId);
      const from = ids.indexOf(postId);
      const to = ids.indexOf(onto);
      if (from < 0 || to < 0) {
        return;
      }
      const order = [...ids];
      order.splice(from, 1);
      order.splice(to, 0, postId);
      return run(
        postId,
        () =>
          fetch('/compose/queue/reorder', {
            method: 'POST',
            body: JSON.stringify({ postIds: order.slice(0, Math.max(from, to) + 1) }),
          }),
        () => {
          toast.success(t('desk_queue_reordered', 'Queue reordered'));
        }
      );
    },
    [queue.data, run, fetch, toast]
  );

  const actions: QueueRowActions = useMemo(
    () => ({
      open: (row) => row.post && router.push(`/write?draft=${encodeURIComponent(row.post.postId)}`),
      write: (row) => {
        if (row.slot && !row.post && !row.taken) {
          router.push(`/write?slot=${encodeURIComponent(row.slot)}`);
        }
      },
      top: (row) => row.post && !row.post.locked && moveTo(row.post.postId, { position: 'top' }),
      next: (row) => row.post && !row.post.locked && moveTo(row.post.postId, { position: 'next' }),
      move: (row) => row.post && !row.post.locked && setMoving(row),
      unschedule: (row) => {
        const post = row.post;
        if (!post || post.locked) {
          return;
        }
        run(
          post.postId,
          () => fetch(`/compose/${encodeURIComponent(post.postId)}/unschedule`, { method: 'POST' }),
          () => {
            toast.success(
              t('desk_queue_unscheduled', 'Back in drafts'),
              row.slot
                ? { label: t('desk_queue_undo', 'Undo'), run: () => moveTo(post.postId, { slot: row.slot! }) }
                : undefined
            );
          },
          row.slot ? `slot:${row.slot}` : post.postId
        );
      },
      drop: (row, postId) => {
        if (row.post) {
          // onto a queued post: it takes that post's place in the queue
          // order, the posts between move along one slot
          if (queue.data?.posts.some((p) => p.postId === postId)) {
            reorder(postId, row.post.postId);
          } else {
            toast.warning(t('desk_queue_drop_taken', 'That slot is taken. Drop the draft on an empty slot.'));
          }
          return;
        }
        if (row.slot && !row.taken) {
          moveTo(postId, { slot: row.slot });
        }
      },
    }),
    [router, moveTo, run, fetch, toast, queue.data, reorder]
  );

  // j / k through the rows, then an action on the selected one
  const step = useCallback(
    (by: number) => {
      if (!rows.length) {
        return;
      }
      const at = rows.findIndex((r) => r.key === selected);
      setSelected(rows[Math.min(rows.length - 1, Math.max(0, at + by))].key);
    },
    [rows, selected]
  );
  const onSelected = useCallback(
    (action: keyof Omit<QueueRowActions, 'drop'>) => () => current && actions[action](current),
    [current, actions]
  );
  const listKeys = { group: 'list' as const, scope: 'list' as const };
  useDeskShortcut('j', () => step(1), { ...listKeys, description: t('desk_shortcut_queue_down', 'Next row') });
  useDeskShortcut('k', () => step(-1), { ...listKeys, description: t('desk_shortcut_queue_up', 'Previous row') });
  useDeskShortcut('t', onSelected('top'), { ...listKeys, description: t('desk_shortcut_queue_top', 'Move to top') });
  useDeskShortcut('n', onSelected('next'), { ...listKeys, description: t('desk_shortcut_queue_next', 'Next free slot') });
  useDeskShortcut('m', onSelected('move'), { ...listKeys, description: t('desk_shortcut_queue_move', 'Move to a slot') });
  useDeskShortcut('u', onSelected('unschedule'), { ...listKeys, description: t('desk_shortcut_queue_unschedule', 'Unschedule') });
  useDeskShortcut(
    'enter',
    () => {
      // a focused button or link (a tab, ⋯, Write for this slot) takes its
      // own Enter
      if (!current || document.activeElement?.closest('button, a')) {
        return;
      }
      if (current.post) {
        actions.open(current);
      } else {
        actions.write(current);
      }
    },
    { ...listKeys, description: t('desk_shortcut_queue_open', 'Open in Write, or write for an empty slot') }
  );

  // n is the list's Next free slot; on the week grid it stays New draft
  useDeskShortcut('n', () => router.push('/write'), {
    group: 'list',
    enabled: view === 'week',
    description: t('desk_shortcut_new_draft', 'New draft'),
  });

  const nextUp = allRows.find((r) => r.post);
  const sunday = weekStart(week);
  const loading = (slots.isLoading && !slots.data) || (queue.isLoading && !queue.data);
  const error = slots.error || queue.error;

  return (
    <DeskPage
      title={
        view === 'week'
          ? t('desk_queue_week_of', 'Week of {{date}}', { date: formatWeekOf(sunday) })
          : t('desk_nav_queue', 'Queue')
      }
      width={view === 'week' ? 1120 : 680}
      rail={<DeskWriteList current={null} draggable />}
      actions={
        <>
          <DeskTabs<QueueView>
            variant="segmented"
            label={t('desk_queue_view', 'Queue view')}
            value={view}
            onChange={setView}
            items={[
              { value: 'list', label: <span className="whitespace-nowrap">{t('desk_queue_up_next', 'Up next')}</span> },
              { value: 'week', label: t('desk_queue_week', 'Week') },
            ]}
          />
          <span className="hidden md:inline-flex h-[34px] px-[12px] items-center gap-[6px] rounded-[8px] text-[13px] font-[600] text-desk-text shadow-[inset_0_0_0_1px_var(--desk-border)]">
            <DeskIcon name="globe" size={14} className="text-desk-muted" />
            America/Toronto
          </span>
          {view === 'week' && (
            <span className="inline-flex items-center rounded-[8px] shadow-[inset_0_0_0_1px_var(--desk-border)]">
              <DeskIconButton
                icon="left"
                size="sm"
                label={t('desk_queue_previous_week', 'Previous week')}
                disabled={week === 0}
                onClick={() => setWeek((w) => w - 1)}
              />
              <DeskButton variant="ghost" size="sm" onClick={() => setWeek(0)} aria-pressed={week === 0}>
                {t('desk_queue_today', 'Today')}
              </DeskButton>
              <DeskIconButton
                icon="right"
                size="sm"
                label={t('desk_queue_next_week', 'Next week')}
                disabled={week >= QUEUE_WEEKS - 1}
                onClick={() => setWeek((w) => w + 1)}
              />
            </span>
          )}
        </>
      }
    >
      {stale && (
        <div
          role="alert"
          className="mb-[16px] px-[14px] py-[10px] flex items-center gap-[12px] rounded-[10px] bg-desk-warning-soft text-desk-warning text-[13px] font-[600]"
        >
          <span className="flex-1">
            {t('desk_queue_stale', 'The queue changed since you loaded it, so nothing moved.')}
          </span>
          <DeskButton
            size="sm"
            variant="primary"
            onClick={async () => {
              await refresh();
              setStale(false);
            }}
          >
            {t('desk_queue_refresh', 'Refresh')}
          </DeskButton>
        </div>
      )}

      {publishing.error && !error && (
        <p role="alert" className="mb-[16px] px-[12px] py-[8px] rounded-[8px] bg-desk-danger-soft text-desk-danger text-[13px] font-[600]">
          {t('desk_queue_publishing_error', 'Couldn’t load what is being published: {{message}}', {
            message: publishing.error.message,
          })}
        </p>
      )}
      <DeskQueuePublishing posts={publishing.data?.posts || []} />

      {error ? (
        <p role="alert" className="px-[12px] py-[8px] rounded-[8px] bg-desk-danger-soft text-desk-danger text-[13px] font-[600]">
          {t('desk_queue_error', 'Couldn’t load the queue: {{message}}', { message: error.message })}
        </p>
      ) : loading ? (
        <DeskSkeleton lines={8} />
      ) : view === 'week' ? (
        <DeskQueueWeek rows={allRows} sunday={sunday} busy={busy} actions={actions} />
      ) : (
        <>
          {nextUp?.post && (
            <div className="mb-[20px] px-[14px] py-[10px] flex flex-wrap items-center gap-x-[12px] gap-y-[2px] rounded-[10px] bg-desk-accent-soft text-[13px]">
              <span className="font-[700] text-desk-accent">
                {t('desk_queue_next_up', 'Next up · {{when}}', { when: dayjs(nextUp.post.publishDate).fromNow() })}
              </span>
              <span className="font-[500] text-desk-text">
                {formatDayTime(new Date(nextUp.post.publishDate))} ET
                {nextUp.slot ? ` (${t('desk_queue_slot', 'slot {{time}}', { time: formatSlotTime(nextUp.at) })})` : ''}
              </span>
            </div>
          )}
          {!rows.length ? (
            <DeskEmptyState
              title={t('desk_queue_no_slots', 'No slots ahead')}
              description={t('desk_queue_no_slots_text', 'There are no posting slots left in the next four weeks.')}
            />
          ) : (
            <DeskQueueList rows={rows} selected={selected} busy={busy} onSelect={setSelected} actions={actions} />
          )}
          {moreDays && (
            <div className="pt-[16px] flex justify-center">
              <DeskButton variant="ghost" onClick={() => setExtraDays((d) => d + 3)}>
                {t('desk_queue_more_days', 'Show more days')}
              </DeskButton>
            </div>
          )}
        </>
      )}

      <DeskQueueMove
        row={moving}
        rows={allRows}
        busy={!!busy}
        dayLabel={dayLabel}
        onClose={() => setMoving(null)}
        onMove={(body) => {
          const postId = moving?.post?.postId;
          setMoving(null);
          if (postId) {
            moveTo(postId, body);
          }
        }}
      />
    </DeskPage>
  );
};

// Move (m): the next free slot, the top of the queue, or an exact free slot
// of the next week.
const DeskQueueMove: FC<{
  row: QueueRow | null;
  rows: QueueRow[];
  busy: boolean;
  dayLabel: ReturnType<typeof useDayLabel>;
  onClose: () => void;
  onMove: (body: { slot: string } | { position: 'next' | 'top' }) => void;
}> = ({ row, rows, busy, dayLabel, onClose, onMove }) => {
  const t = useT();
  const free = useMemo(() => {
    const days: { date: string; rows: QueueRow[] }[] = [];
    for (const r of rows) {
      if (!r.slot || r.post || r.taken) {
        continue;
      }
      const last = days[days.length - 1];
      if (last?.date === r.date) {
        last.rows.push(r);
      } else if (days.length < 7) {
        days.push({ date: r.date, rows: [r] });
      }
    }
    return days;
  }, [rows]);
  const text = row?.post ? firstLine(row.post, t('desk_write_image_post', 'Image post')) : '';
  return (
    <DeskDialog
      open={!!row}
      onClose={onClose}
      width={520}
      title={t('desk_queue_move_title', 'Move to a slot')}
      description={<span className="line-clamp-1">{text}</span>}
    >
      <div className="flex flex-col gap-[12px]">
        <div className="grid grid-cols-2 gap-[8px]">
          <DeskButton data-desk-autofocus disabled={busy} onClick={() => onMove({ position: 'next' })}>
            <DeskIcon name="arrow" size={14} />
            {t('desk_queue_next', 'Next free slot')}
          </DeskButton>
          <DeskButton disabled={busy} onClick={() => onMove({ position: 'top' })}>
            <DeskIcon name="queue" size={14} />
            {t('desk_queue_top', 'Move to top')}
          </DeskButton>
        </div>
        <div className="max-h-[320px] overflow-y-auto rounded-[12px] shadow-[inset_0_0_0_1px_var(--desk-border)] p-[8px]">
          {!free.length ? (
            <p className="p-[10px] text-[13px] font-[500] text-desk-muted">
              {t('desk_queue_no_free', 'No free slot in the next four weeks.')}
            </p>
          ) : (
            free.map((day) => {
              const { name, short } = dayLabel(day.date);
              return (
                <section key={day.date} className="pb-[6px]">
                  <h3 className="px-[6px] py-[4px] text-[13px] font-[700] text-desk-text">
                    {name} <span className="font-[500] text-desk-muted">{short}</span>
                  </h3>
                  {day.rows.map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      disabled={busy}
                      onClick={() => onMove({ slot: r.slot! })}
                      className="group w-full h-[36px] px-[10px] flex items-center rounded-[8px] text-start hover:bg-desk-subtle disabled:opacity-45"
                    >
                      <span className="text-[13px] font-[600] text-desk-text">{formatSlotTime(r.at)}</span>
                      <span className="ms-auto text-[13px] font-[500] text-desk-muted group-hover:text-desk-text">
                        {t('desk_queue_move_here', 'Move here')}
                      </span>
                    </button>
                  ))}
                </section>
              );
            })
          )}
        </div>
        <p className="text-[13px] font-[500] text-desk-muted">
          {t('desk_write_jitter_note', 'Picking a slot adds a few minutes of jitter. A typed time is used exactly.')}
        </p>
      </div>
    </DeskDialog>
  );
};
