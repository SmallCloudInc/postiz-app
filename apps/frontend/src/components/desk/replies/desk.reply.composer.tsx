'use client';

import { FC, useCallback, useRef, useState } from 'react';
import useSWR from 'swr';
import { create } from 'zustand';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import { useDeskChannelId } from '@gitroom/frontend/components/desk/desk.rail';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { readError } from '@gitroom/frontend/components/desk/write/desk.write.data';
import {
  formatClock,
  formatDayTime,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import {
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
  // of the item: who he answers, and its day
  authorHandle?: string;
  date: string;
}

// what the composer needs of the item he answers
type ReplyTarget = { id: string; date: string; status: string; authorHandle?: string };

// What he typed, by item, kept while he moves between items, days and pages:
// a reply cancelled on Replies has its text back in Research.
const useReplyTexts = create<{
  texts: Record<string, string>;
  setText: (id: string, text: string) => void;
}>((set) => ({
  texts: {},
  setText: (id, text) => set((state) => ({ texts: { ...state.texts, [id]: text } })),
}));

// an answered thread on Replies, in the tab it is in
export const replyHref = (item: ReplyItem) =>
  `/replies?date=${item.date}&tab=${isOpenReply(item) ? 'open' : 'done'}&item=${encodeURIComponent(item.id)}`;
// an idea on Research, with the reply box open
export const researchReplyHref = (item: ReplyItem) =>
  `/research?date=${item.date}&reply=${encodeURIComponent(item.id)}`;

// the account he replies as, "@viper_fx"
export const useReplyHandle = () => {
  const { data: channelId } = useDeskChannelId();
  const { data: integrations } = useIntegrationList();
  const channel = (integrations || []).find((i: { id: string }) => i.id === channelId);
  return channel?.display ? `@${channel.display}` : '';
};

// An ET day's threads (none without a date). Asks again while a reply is on
// its way out, so its link shows once X confirms it.
export const useDeskReplies = (date: string | null) => {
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
  return useSWR<{ date: string; items: ReplyItem[] }>(date ? `/replies?date=${date}` : null, load, {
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

// The reply composer of Replies (SMA-84) and Research (SMA-103): his text,
// then a dry run and the confirm dialog (DeskReplyConfirm), then the send.
export const useReplyComposer = ({
  reload,
  onView,
  onSent,
}: {
  reload: () => Promise<unknown>;
  // View on the toast of a sent or scheduled reply
  onView: (id: string, date: string) => void;
  // before the reload
  onSent?: (id: string) => void;
}) => {
  const t = useT();
  const fetch = useFetch();
  const toast = useDeskToast();
  const { texts, setText } = useReplyTexts();
  const [busy, setBusy] = useState(false);
  // read by a second press before the first one rendered
  const busyRef = useRef(false);
  const [confirm, setConfirm] = useState<ReplyCheck | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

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
          await reload();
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
    [toast, reload]
  );

  const post = useCallback(
    (id: string, action: 'send' | 'cancel', body: object = {}) =>
      fetch(`/replies/${encodeURIComponent(id)}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    [fetch]
  );

  // the confirm step: the checks, with nothing sent
  const check = useCallback(
    (item: ReplyTarget, mode: ReplyMode) => {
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
        async (res) => setConfirm({ ...(await res.json()), authorHandle: item.authorHandle, date: item.date })
      );
    },
    [texts, run, post, toast, t]
  );

  const send = useCallback(() => {
    if (!confirm) {
      return;
    }
    const { id, date, text, mode, slot } = confirm;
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
          { label: t('desk_replies_view', 'View'), run: () => onView(id, date) }
        );
        onSent?.(id);
        await reload();
      }
    );
  }, [confirm, run, post, setText, toast, reload, onView, onSent, t]);

  return { texts, setText, busy, boxRef, run, post, check, send, confirm, setConfirm };
};

// the exact text and where it goes; nothing is sent before he confirms it
export const DeskReplyConfirm: FC<{
  composer: Pick<ReturnType<typeof useReplyComposer>, 'busy' | 'send' | 'confirm' | 'setConfirm'>;
}> = ({ composer: { busy, send, confirm, setConfirm } }) => {
  const t = useT();
  return (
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
              handle: confirm?.authorHandle,
              slot: formatDayTime(new Date(confirm.slot)),
            })
          : t('desk_replies_confirm_to', 'It is posted publicly, as a reply to @{{handle}}.', {
              handle: confirm?.authorHandle,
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
  );
};
