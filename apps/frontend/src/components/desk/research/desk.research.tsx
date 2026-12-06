'use client';

import { FC, useCallback, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import {
  useDeskShortcut,
  useDeskShortcutScope,
} from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskEmptyState, DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import {
  readError,
  ResearchItem,
  useResearchDay,
} from '@gitroom/frontend/components/desk/write/desk.write.data';
import {
  etDateOf,
  formatSlotTime,
  fromET,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import { addDays, useDayLabel } from '@gitroom/frontend/components/desk/queue/desk.queue.list';
import {
  DeskReplyConfirm,
  useDeskReplies,
  useReplyComposer,
} from '@gitroom/frontend/components/desk/replies/desk.reply.composer';
import {
  canReply,
  DeskResearchCard,
  DeskResearchReply,
  quoteHref,
  writeHref,
} from '@gitroom/frontend/components/desk/research/desk.research.card';

// Social pushes research every evening at 10:45 PM ET
const PUSH_HOUR = 22;
const PUSH_MINUTE = 45;
// how long `g` waits for the letter of a "go to" shortcut
const GO_TO_MS = 1000;

const pushOn = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return fromET(y, m, d, PUSH_HOUR, PUSH_MINUTE);
};
const nextPush = () => {
  const today = etDateOf(new Date());
  const push = pushOn(today);
  return push.getTime() > Date.now() ? push : pushOn(addDays(today, 1));
};
const isDay = (date: string | null): date is string =>
  !!date &&
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  !isNaN(Date.parse(date)) &&
  addDays(date, 0) === date;

// /research?date= (SMA-87): Social's post ideas for an ET day. He writes from
// them himself: Write about it and Quote it open Write with no text, Reply
// (SMA-103) opens the Replies composer on the idea. The page calls only
// Postiz's own routes; X is asked only when he sends a reply.
export const DeskResearch: FC = () => {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const fetch = useFetch();
  const toast = useDeskToast();
  const dayLabel = useDayLabel();
  useDeskShortcutScope('list');

  const today = etDateOf(new Date());
  const dateParam = params.get('date');
  const date = isDay(dateParam) ? dateParam : today;
  const { data, error, isLoading, mutate } = useResearchDay(date);

  // the idea he moved to; until then the first one is current, without
  // taking the focus from the day buttons
  const [selected, setSelected] = useState<string | null>(params.get('reply'));
  // the idea with the reply box open (?reply= opens it, from Replies)
  const [replying, setReplying] = useState<string | null>(params.get('reply'));
  const [busy, setBusy] = useState<string | null>(null);
  // the change in flight, read by callbacks made before it started (Undo)
  const busyRef = useRef<string | null>(null);

  // what is left to decide first, then what he used and set aside
  const sections = useMemo(() => {
    const items = data?.items || [];
    return [
      { status: 'new', title: '', items: items.filter((i) => i.status === 'new') },
      { status: 'used', title: t('desk_research_used', 'Used'), items: items.filter((i) => i.status === 'used') },
      {
        status: 'dismissed',
        title: t('desk_research_dismissed', 'Dismissed'),
        items: items.filter((i) => i.status === 'dismissed'),
      },
    ].filter((s) => s.items.length);
  }, [data, t]);
  const rows = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  const current = rows.find((r) => r.id === selected) || rows[0] || null;

  // where his replies are, read once an idea of the day was used
  const replies = useDeskReplies(rows.some((r) => r.status === 'used') ? date : null);
  const replyOf = (item: ResearchItem) =>
    replies.data || replies.error ? replies.data?.items.find((r) => r.id === item.id) || null : undefined;

  // moving to another idea closes the reply box; its text is kept
  const select = (id: string) => {
    setSelected(id);
    setReplying((open) => (open === id ? open : null));
  };
  // what is selected once an idea is decided: the next one, or the one before
  const following = (id: string) => {
    const open = rows.filter((r) => r.status === 'new');
    const at = open.findIndex((r) => r.id === id);
    return (open[at + 1] || open[at - 1])?.id || id;
  };
  const composer = useReplyComposer({
    reload: async () => {
      await replies.mutate();
      await mutate();
    },
    onView: (id, day) => router.push(`/replies?date=${day}&tab=done&item=${encodeURIComponent(id)}`),
    onSent: (id) => {
      setReplying(null);
      setSelected(following(id));
    },
  });
  const replyTo = (item: ResearchItem) => {
    setSelected(item.id);
    setReplying(item.id);
    composer.boxRef.current?.focus();
  };

  const goTo = useCallback(
    (day: string) => {
      setSelected(null);
      setReplying(null);
      router.replace(day === etDateOf(new Date()) ? '/research' : `/research?date=${day}`, { scroll: false });
    },
    [router]
  );

  // dismissed, or back to new; then the day reloads in place
  const decide = useCallback(
    async (item: ResearchItem, status: 'new' | 'dismissed', follow: string) => {
      if (busyRef.current) {
        return false;
      }
      busyRef.current = item.id;
      setBusy(item.id);
      try {
        const res = await fetch(`/research/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        if (!res.ok) {
          toast.warning(await readError(res));
          return false;
        }
        // before the reload moves the item to its new section, so the page
        // doesn't scroll after it
        setSelected(follow);
        await mutate();
        return true;
      } catch (e) {
        toast.warning((e as Error).message);
        return false;
      } finally {
        busyRef.current = null;
        setBusy(null);
      }
    },
    [fetch, mutate, toast]
  );

  const restore = useCallback((item: ResearchItem) => decide(item, 'new', item.id), [decide]);
  const dismiss = useCallback(
    async (item: ResearchItem) => {
      if (await decide(item, 'dismissed', following(item.id))) {
        toast.success(t('desk_research_dismissed', 'Dismissed'), {
          label: t('desk_queue_undo', 'Undo'),
          run: () => restore(item),
        });
      }
    },
    [rows, decide, restore, toast, t]
  );

  // j / k through the ideas, then an action on the selected one
  const step = (by: number) => {
    if (rows.length) {
      const at = rows.findIndex((r) => r.id === current?.id);
      select(rows[Math.min(rows.length - 1, Math.max(0, at + by))].id);
    }
  };
  // `g w`, `g q` and `g r` go to Write, Queue and Research; their second key
  // also reaches the plain w, q and r below, which leave it alone
  const goToAt = useRef(0);
  const open = (href: (item: ResearchItem) => string) => {
    if (current?.status === 'new' && Date.now() - goToAt.current > GO_TO_MS) {
      router.push(href(current));
    }
  };
  const listKeys = { group: 'list' as const, scope: 'list' as const };
  useDeskShortcut('g', () => {
    goToAt.current = Date.now();
  }, { scope: 'list' });
  useDeskShortcut('j', () => step(1), { ...listKeys, description: t('desk_shortcut_research_down', 'Next idea') });
  useDeskShortcut('k', () => step(-1), { ...listKeys, description: t('desk_shortcut_research_up', 'Previous idea') });
  useDeskShortcut('w', () => open(writeHref), {
    ...listKeys,
    description: t('desk_research_write', 'Write about it'),
  });
  useDeskShortcut('q', () => open(quoteHref), { ...listKeys, description: t('desk_research_quote', 'Quote it') });
  useDeskShortcut(
    'r',
    () => current && canReply(current) && Date.now() - goToAt.current > GO_TO_MS && replyTo(current),
    { ...listKeys, description: t('desk_research_reply_key', 'Reply to the post') }
  );
  // the reply box's keys, as on Replies; Esc in the box only leaves it
  const answering = current?.id === replying && canReply(current) ? current : null;
  const replyKeys = { ...listKeys, enabled: !!answering };
  useDeskShortcut('mod+enter', () => answering && composer.check(answering, 'now'), {
    ...replyKeys,
    allowInInputs: true,
    description: t('desk_shortcut_replies_send', 'Send the reply (asks first)'),
  });
  useDeskShortcut('l', () => answering && composer.check(answering, 'later'), {
    ...replyKeys,
    description: t('desk_shortcut_replies_later', 'Send it later, at the next slot'),
  });
  useDeskShortcut('escape', () => setReplying(null), {
    ...replyKeys,
    description: t('desk_shortcut_research_reply_close', 'Close the reply box'),
  });
  useDeskShortcut('x', () => current?.status === 'new' && dismiss(current), {
    ...listKeys,
    description: t('desk_research_dismiss', 'Dismiss'),
  });

  const { name, short } = dayLabel(date);
  const push = nextPush();
  const pushDay = etDateOf(push) === today ? t('desk_research_push_today', 'today') : t('desk_research_push_tomorrow', 'tomorrow');

  return (
    <DeskPage
      crumb
      title={t('desk_nav_research', 'Research')}
      width={720}
      actions={
        <span className="inline-flex items-center rounded-[8px] shadow-[inset_0_0_0_1px_var(--desk-border)]">
          <DeskIconButton
            icon="left"
            size="sm"
            label={t('desk_research_previous_day', 'Previous day')}
            onClick={() => goTo(addDays(date, -1))}
          />
          <DeskButton variant="ghost" size="sm" onClick={() => goTo(today)} aria-pressed={date === today}>
            {t('desk_queue_today', 'Today')}
          </DeskButton>
          <DeskIconButton
            icon="right"
            size="sm"
            label={t('desk_research_next_day', 'Next day')}
            onClick={() => goTo(addDays(date, 1))}
          />
        </span>
      }
    >
      <div className="flex flex-col gap-[4px] pb-[20px]">
        <h1 className="text-[28px] leading-[34px] font-[700] tracking-[-0.02em] text-desk-text">
          {t('desk_nav_research', 'Research')}
        </h1>
        <p className="text-[14px] leading-[18px] font-[500] text-desk-muted">
          {name} · {short}
        </p>
      </div>

      {error && !data ? (
        <p role="alert" className="px-[12px] py-[8px] rounded-[8px] bg-desk-danger-soft text-desk-danger text-[13px] font-[600]">
          {t('desk_research_error', 'Couldn’t load the research: {{message}}', { message: error.message })}
        </p>
      ) : isLoading && !data ? (
        <DeskSkeleton lines={8} />
      ) : !rows.length ? (
        <DeskEmptyState
          title={t('desk_research_empty', 'No research for this day')}
          description={t('desk_research_next_push', 'Social’s next push is {{day}} at {{time}} ET.', {
            day: pushDay,
            time: formatSlotTime(push),
          })}
        />
      ) : (
        <div className="flex flex-col gap-[28px]">
          {sections.map((section) => (
            <section key={section.status} aria-label={section.title || t('desk_research_new', 'New')}>
              {!!section.title && (
                <h2 className="pb-[4px] text-[12px] font-[700] uppercase tracking-[0.04em] text-desk-muted">
                  {section.title} · {section.items.length}
                </h2>
              )}
              <div role="list">
                {section.items.map((item) => (
                  <DeskResearchCard
                    key={item.id}
                    item={item}
                    selected={item.id === current?.id}
                    focused={item.id === selected}
                    busy={item.id === busy}
                    reply={replyOf(item)}
                    onSelect={() => select(item.id)}
                    onReply={() => replyTo(item)}
                    onDismiss={() => dismiss(item)}
                    onRestore={() => restore(item)}
                  >
                    {item.id === answering?.id && (
                      <DeskResearchReply item={item} composer={composer} onClose={() => setReplying(null)} />
                    )}
                  </DeskResearchCard>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      <DeskReplyConfirm composer={composer} />
    </DeskPage>
  );
};
