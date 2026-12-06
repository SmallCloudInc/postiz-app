'use client';

import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { useDeskChannelId } from '@gitroom/frontend/components/desk/desk.rail';
import {
  useDeskShortcut,
  useDeskShortcutScope,
} from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskChip } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskEmptyState, DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { readError } from '@gitroom/frontend/components/desk/write/desk.write.data';
import {
  etDateOf,
  formatClock,
  formatDayTime,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import {
  DeskReplyItem,
  isOpenReply,
  ReplyItem,
} from '@gitroom/frontend/components/desk/replies/desk.reply.item';

type ReplyMode = 'now' | 'later';

// what POST /replies/:id/send returns for a dry run, the confirm step
interface ReplyCheck {
  id: string;
  mode: ReplyMode;
  text: string;
  slot: string | null;
  alreadyReplied: boolean;
  oldThreadHours: number | null;
}

const shiftDate = (date: string, days: number) => {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};
// "Sun, Dec 6"
const formatDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

// An ET day's threads. Asks again while a reply is on its way out, so its
// link shows once X confirms it.
const useDeskReplies = (date: string) => {
  const fetch = useFetch();
  const load = useCallback(
    async (path: string) => {
      const res = await fetch(path);
      if (!res.ok) {
        throw new Error(await readError(res));
      }
      return res.json();
    },
    [fetch]
  );
  return useSWR<{ date: string; items: ReplyItem[] }>(`/replies?date=${date}`, load, {
    refreshInterval: (data) => {
      const queued = (data?.items || []).filter((i) => i.reply?.state === 'QUEUE');
      return !queued.length
        ? 0
        : queued.some((i) => new Date(i.reply!.publishDate).getTime() < Date.now() + 30000)
        ? 3000
        : 30000;
    },
  });
};

// /replies (SMA-84): threads worth answering, as pointers. He writes the
// reply in the box and confirms it; nothing is drafted or sent for him.
export const DeskReplies: FC = () => {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const fetch = useFetch();
  const toast = useDeskToast();
  useDeskShortcutScope('list');

  const today = etDateOf(new Date());
  const asked = params.get('date') || '';
  const date =
    /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today;
  const { data, error, isLoading, mutate } = useDeskReplies(date);
  const { data: channelId } = useDeskChannelId();
  const { data: integrations } = useIntegrationList();
  const channel = (integrations || []).find((i: { id: string }) => i.id === channelId);

  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [selected, setSelected] = useState<string | null>(null);
  // what he typed, by item, kept while he moves between items and days
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // read by a second press before the first one rendered
  const busyRef = useRef(false);
  const [confirm, setConfirm] = useState<ReplyCheck | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  const open = useMemo(() => (data?.items || []).filter(isOpenReply), [data]);
  const done = useMemo(() => (data?.items || []).filter((i) => !isOpenReply(i)), [data]);
  const items = tab === 'open' ? open : done;
  const current = items.find((i) => i.id === selected) || null;
  useEffect(() => {
    if (items.length && !current) {
      setSelected(items[0].id);
    }
  }, [items, current]);

  const setText = useCallback(
    (id: string, text: string) => setTexts((all) => ({ ...all, [id]: text })),
    []
  );
  const goTo = useCallback(
    (next: string) =>
      router.replace(next === today ? '/replies' : `/replies?date=${next}`, { scroll: false }),
    [router, today]
  );

  // one request at a time; a refusal shows the API's message
  const run = useCallback(
    async (action: () => Promise<Response>, then: (res: Response) => Promise<void>) => {
      if (busyRef.current) {
        return;
      }
      busyRef.current = true;
      setBusy(true);
      try {
        const res = await action();
        if (!res.ok) {
          toast.warning(await readError(res));
          setConfirm(null);
          await mutate();
          return;
        }
        await then(res);
      } catch (e) {
        toast.warning((e as Error).message);
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [toast, mutate]
  );

  const post = useCallback(
    (id: string, action: 'send' | 'cancel', body: object = {}) =>
      fetch(`/replies/${encodeURIComponent(id)}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    [fetch]
  );
  const decide = useCallback(
    (id: string, status: 'new' | 'dismissed') =>
      fetch(`/replies/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    [fetch]
  );

  // the confirm step: the checks, with nothing sent
  const check = useCallback(
    (item: ReplyItem, mode: ReplyMode) => {
      const text = (texts[item.id] || '').trim();
      if (item.status !== 'new') {
        return;
      }
      if (!text) {
        boxRef.current?.focus();
        toast.warning(t('desk_replies_empty', 'Write your reply first'));
        return;
      }
      return run(
        () => post(item.id, 'send', { text, mode, dryRun: true }),
        async (res) => setConfirm(await res.json())
      );
    },
    [texts, run, post, toast]
  );

  const send = useCallback(() => {
    if (!confirm) {
      return;
    }
    const { id, text, mode, slot } = confirm;
    return run(
      () => post(id, 'send', { text, mode, ...(slot ? { slot } : {}) }),
      async (res) => {
        const sent: { publishDate: string } = await res.json();
        setConfirm(null);
        setText(id, '');
        toast.success(
          slot
            ? t('desk_replies_scheduled', 'Scheduled · {{slot}} slot · posts ≈{{time}}', {
                slot: formatDayTime(new Date(slot)),
                time: formatClock(new Date(sent.publishDate)),
              })
            : t('desk_replies_sending', 'Reply on its way'),
          { label: t('desk_replies_view', 'View'), run: () => { setTab('done'); setSelected(id); } }
        );
        await mutate();
      }
    );
  }, [confirm, run, post, setText, toast, mutate]);

  // back to open, with the text he had written
  const reopen = useCallback(
    (item: ReplyItem) =>
      run(
        () => decide(item.id, 'new'),
        async () => {
          if (item.reply?.text && !texts[item.id]) {
            setText(item.id, item.reply.text);
          }
          await mutate();
          setTab('open');
          setSelected(item.id);
        }
      ),
    [run, decide, texts, setText, mutate]
  );

  const dismiss = useCallback(
    (item: ReplyItem) => {
      if (item.status !== 'new') {
        return;
      }
      return run(
        () => decide(item.id, 'dismissed'),
        async () => {
          // the next thread takes the selection
          const at = open.findIndex((i) => i.id === item.id);
          setSelected((open[at + 1] || open[at - 1])?.id || null);
          toast.success(t('desk_replies_dismissed', 'Dismissed'), {
            label: t('desk_queue_undo', 'Undo'),
            run: () => reopen(item),
          });
          await mutate();
        }
      );
    },
    [run, decide, open, toast, reopen, mutate]
  );

  const cancel = useCallback(
    (item: ReplyItem) =>
      run(
        () => post(item.id, 'cancel'),
        async (res) => {
          const { text }: { text: string } = await res.json();
          setText(item.id, text);
          toast.success(t('desk_replies_cancelled', 'Not scheduled any more. Your text is back in the box.'));
          await mutate();
          setTab('open');
          setSelected(item.id);
        }
      ),
    [run, post, setText, toast, mutate]
  );

  const step = (by: number) => {
    const at = items.findIndex((i) => i.id === selected);
    const next = items[Math.min(items.length - 1, Math.max(0, at + by))];
    if (next) {
      setSelected(next.id);
    }
  };
  const listKeys = { group: 'list' as const, scope: 'list' as const };
  useDeskShortcut('j', () => step(1), { ...listKeys, description: t('desk_shortcut_replies_down', 'Next thread') });
  useDeskShortcut('k', () => step(-1), { ...listKeys, description: t('desk_shortcut_replies_up', 'Previous thread') });
  useDeskShortcut('r', () => boxRef.current?.focus(), { ...listKeys, description: t('desk_shortcut_replies_reply', 'Write a reply') });
  useDeskShortcut('mod+enter', () => current && check(current, 'now'), {
    ...listKeys,
    allowInInputs: true,
    description: t('desk_shortcut_replies_send', 'Send the reply (asks first)'),
  });
  useDeskShortcut('l', () => current && check(current, 'later'), { ...listKeys, description: t('desk_shortcut_replies_later', 'Send it later, at the next slot') });
  useDeskShortcut('x', () => current && dismiss(current), { ...listKeys, description: t('desk_shortcut_replies_dismiss', 'Dismiss the thread') });

  const confirming = data?.items.find((i) => i.id === confirm?.id);

  return (
    <DeskPage
      crumb
      title={t('desk_nav_replies', 'Replies')}
      width={720}
      actions={
        <span className="inline-flex items-center rounded-[8px] shadow-[inset_0_0_0_1px_var(--desk-border)]">
          <DeskIconButton icon="left" size="sm" label={t('desk_replies_previous_day', 'Previous day')} onClick={() => goTo(shiftDate(date, -1))} />
          <DeskButton variant="ghost" size="sm" onClick={() => goTo(today)} aria-pressed={date === today}>
            {date === today ? t('desk_queue_today', 'Today') : formatDate(date)}
          </DeskButton>
          <DeskIconButton icon="right" size="sm" label={t('desk_replies_next_day', 'Next day')} onClick={() => goTo(shiftDate(date, 1))} />
        </span>
      }
    >
      <div className="mb-[24px] flex flex-wrap items-end gap-[12px]">
        <div className="flex-1 min-w-[220px]">
          <h1 className="text-[28px] leading-[34px] font-[700] tracking-[-0.02em] text-desk-text">
            {t('desk_nav_replies', 'Replies')}
          </h1>
          <p className="mt-[4px] text-[14px] font-[500] text-desk-muted">
            {t('desk_replies_subtitle', 'Threads worth answering, in your own words')} · {formatDate(date)}
          </p>
        </div>
        <div className="flex gap-[8px]">
          <DeskChip selected={tab === 'open'} onClick={() => setTab('open')}>
            {t('desk_replies_open', 'Open')} · {open.length}
          </DeskChip>
          <DeskChip selected={tab === 'done'} onClick={() => setTab('done')}>
            {t('desk_replies_done', 'Done')} · {done.length}
          </DeskChip>
        </div>
      </div>

      {error && !data ? (
        <p role="alert" className="px-[12px] py-[8px] rounded-[8px] bg-desk-danger-soft text-desk-danger text-[13px] font-[600]">
          {t('desk_replies_error', 'Couldn’t load the replies: {{message}}', { message: error.message })}
        </p>
      ) : isLoading && !data ? (
        <DeskSkeleton lines={8} />
      ) : !items.length ? (
        <DeskEmptyState
          title={
            tab === 'done'
              ? t('desk_replies_none_done', 'Nothing done on this day yet')
              : done.length
              ? t('desk_replies_all_done', 'All done for this day')
              : t('desk_replies_none', 'No threads for this day')
          }
          description={
            tab === 'open' && !done.length
              ? t('desk_replies_none_text', 'Threads Social finds worth answering land here.')
              : undefined
          }
        />
      ) : (
        <>
          <ul className="flex flex-col gap-[4px]">
            {items.map((item) => (
              <DeskReplyItem
                key={item.id}
                item={item}
                selected={item.id === selected}
                text={texts[item.id] || ''}
                busy={busy}
                handle={channel?.display ? `@${channel.display}` : ''}
                boxRef={item.id === selected ? boxRef : undefined}
                onSelect={() => setSelected(item.id)}
                onText={(text) => setText(item.id, text)}
                onSend={() => check(item, 'now')}
                onLater={() => check(item, 'later')}
                onDismiss={() => dismiss(item)}
                onCancel={() => cancel(item)}
                onReopen={() => reopen(item)}
              />
            ))}
          </ul>
          <p className="mt-[20px] text-[12px] font-[600] text-desk-muted">
            {t('desk_replies_keys', 'J / K to move · R to reply · Esc leaves the box · L for later · X to dismiss')}
          </p>
        </>
      )}

      <DeskDialog
        open={!!confirm}
        role="alertdialog"
        width={480}
        onClose={() => !busy && setConfirm(null)}
        title={
          confirm?.mode === 'later'
            ? t('desk_replies_confirm_later', 'Schedule this reply?')
            : t('desk_replies_confirm_now', 'Send this reply now?')
        }
        description={
          confirm?.slot
            ? t('desk_replies_confirm_slot', 'To @{{handle}}, in the {{slot}} ET slot, 3 to 18 minutes after it.', {
                handle: confirming?.authorHandle,
                slot: formatDayTime(new Date(confirm.slot)),
              })
            : t('desk_replies_confirm_to', 'It is posted publicly, as a reply to @{{handle}}.', {
                handle: confirming?.authorHandle,
              })
        }
        footer={
          <>
            <DeskButton disabled={busy} onClick={() => setConfirm(null)}>
              {t('desk_cancel', 'Cancel')}
            </DeskButton>
            <DeskButton
              variant="primary"
              data-desk-autofocus
              loading={busy}
              onClick={send}
              // ⌘↵ still held down from the box doesn't confirm
              onKeyDown={(e) => e.repeat && e.preventDefault()}
            >
              {confirm?.mode === 'later'
                ? t('desk_replies_schedule', 'Schedule reply')
                : t('desk_replies_send', 'Send reply')}
            </DeskButton>
          </>
        }
      >
        <div className="flex flex-col gap-[10px]">
          <p className="max-h-[260px] overflow-y-auto whitespace-pre-wrap break-words rounded-[10px] bg-desk-surface px-[14px] py-[10px] text-[14px] leading-[21px] font-[500] text-desk-text">
            {confirm?.text}
          </p>
          {!!confirm?.oldThreadHours && (
            <p role="note" className="px-[12px] py-[8px] rounded-[8px] bg-desk-warning-soft text-desk-warning text-[13px] font-[600]">
              {t('desk_replies_old_thread', 'The thread will be over {{hours}} hours old by then. Fewer people may see the reply.', {
                hours: confirm.oldThreadHours,
              })}
            </p>
          )}
          {confirm?.alreadyReplied && (
            <p role="note" className="px-[12px] py-[8px] rounded-[8px] bg-desk-warning-soft text-desk-warning text-[13px] font-[600]">
              {t('desk_replies_already', 'You already replied to this post.')}
            </p>
          )}
        </div>
      </DeskDialog>
    </DeskPage>
  );
};
