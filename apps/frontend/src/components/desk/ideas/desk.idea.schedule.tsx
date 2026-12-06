'use client';

import { FC, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useDeskChannelId } from '@gitroom/frontend/components/desk/desk.rail';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { addDays } from '@gitroom/frontend/components/desk/queue/desk.queue.list';
import { docFromView, payload } from '@gitroom/frontend/components/desk/write/desk.write';
import {
  ComposeView,
  readError,
  useComposeDrafts,
  useComposeQueue,
  useComposeRefresh,
  useComposeSlots,
  useLoad,
} from '@gitroom/frontend/components/desk/write/desk.write.data';
import {
  DeskWriteSchedule,
  etDateOf,
  formatDayTime,
  ReplySetting,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import type { IdeaVariation } from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';

// the series' slot is the one nearest to this ET time, in minutes: 2:30 PM
const SERIES_TIME = 14 * 60 + 30;
const minutes = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

// Queues a draft through POST /compose, as Write does, with its text as it is
// saved now: he may have edited it in another tab
const useScheduleDraft = () => {
  const fetch = useFetch();
  const load = useLoad();
  const t = useT();
  return useCallback(
    async (postId: string, when: Record<string, string>, reply?: ReplySetting): Promise<ComposeView> => {
      const drafts: { posts: ComposeView[] } = await load('/compose/drafts');
      const view = drafts.posts.find((p) => p.postId === postId);
      if (!view) {
        throw new Error(t('desk_write_not_found', 'That post isn’t a draft or in the queue any more'));
      }
      const doc = docFromView(view);
      const res = await fetch('/compose', {
        method: 'POST',
        body: JSON.stringify({
          postId: view.postId,
          ...payload({ ...doc, reply: reply || doc.reply }),
          ...when,
        }),
      });
      if (!res.ok) {
        throw new Error(await readError(res));
      }
      return res.json();
    },
    [fetch, load, t]
  );
};

// Write's Schedule dialog for a draft made from a variation
export const DeskIdeaSchedule: FC<{
  postId: string | null;
  onClose: () => void;
  onScheduled: () => Promise<unknown>;
}> = ({ postId, onClose, onScheduled }) => {
  const t = useT();
  const router = useRouter();
  const toast = useDeskToast();
  const refresh = useComposeRefresh();
  const scheduleDraft = useScheduleDraft();
  const drafts = useComposeDrafts();
  const queue = useComposeQueue();
  const slots = useComposeSlots();
  const { data: channelId } = useDeskChannelId();
  const { data: integrations } = useIntegrationList();
  const channel = (integrations || []).find((i: { id: string }) => i.id === channelId);
  const view = drafts.data?.posts.find((p) => p.postId === postId);
  const [reply, setReply] = useState<ReplySetting>('everyone');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (view) {
      setReply(docFromView(view).reply);
    }
  }, [view]);

  const schedule = async (when: Record<string, string>) => {
    if (!view || busy) {
      return;
    }
    setBusy(true);
    try {
      const queued = await scheduleDraft(view.postId, when, reply);
      onClose();
      toast.success(
        t('desk_idea_scheduled_for', 'Scheduled · {{time}}', { time: formatDayTime(new Date(queued.publishDate)) }),
        { label: t('desk_publish_view_queue', 'View in Queue'), run: () => router.push('/queue') }
      );
    } catch (e) {
      toast.warning((e as Error).message);
    } finally {
      setBusy(false);
      refresh();
      onScheduled();
    }
  };

  return (
    <DeskWriteSchedule
      open={!!postId}
      onClose={onClose}
      slots={slots.data?.slots}
      slotsLoading={slots.isLoading}
      queue={queue.data?.posts || []}
      postId={postId}
      busy={busy || !view}
      onNext={() => schedule({ mode: 'next' })}
      onSlot={(slot) => schedule({ mode: 'slot', slot })}
      onAt={(at) => schedule({ mode: 'at', publishAt: at.toISOString() })}
      reply={reply}
      onReply={setReply}
      onPreview={() => router.push(`/write?draft=${encodeURIComponent(postId || '')}`)}
      channel={{
        name: channel?.name || '',
        handle: channel?.display ? `@${channel.display}` : '',
        picture: channel?.picture && !channel.picture.includes('no-picture') ? channel.picture : null,
      }}
      bestTime={null}
    />
  );
};

// A series, one post a day from tomorrow: a post already scheduled keeps its
// day, each other one gets the next day's free slot nearest to 2:30 PM ET.
export const useSeriesPlan = (variations: IdeaVariation[], reload: () => Promise<unknown>) => {
  const t = useT();
  const toast = useDeskToast();
  const refresh = useComposeRefresh();
  const scheduleDraft = useScheduleDraft();
  const slots = useComposeSlots(28);
  const [busy, setBusy] = useState(false);

  const days = useMemo(() => {
    const planned: Record<string, Date> = {};
    const held = new Set<string>();
    for (const { id, post } of variations) {
      if (post && post.state !== 'DRAFT') {
        planned[id] = new Date(post.publishDate);
        held.add(etDateOf(planned[id]));
      }
    }
    const free = (slots.data?.slots || []).filter((slot) => slot.free);
    let date = etDateOf(new Date());
    for (const { id } of variations) {
      if (planned[id]) {
        const day = etDateOf(planned[id]);
        date = day > date ? day : date;
        continue;
      }
      const next = addDays(date, 1);
      const [slot] = free
        .filter((s) => s.date >= next && !held.has(s.date))
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            Math.abs(minutes(a.time) - SERIES_TIME) - Math.abs(minutes(b.time) - SERIES_TIME)
        );
      if (slot) {
        planned[id] = new Date(slot.slot);
        date = slot.date;
      }
    }
    return planned;
  }, [variations, slots.data]);

  const ready = variations.filter((v) => v.post?.state === 'DRAFT' && v.post.edited && days[v.id]);

  const scheduleReady = async () => {
    setBusy(true);
    try {
      for (const variation of ready) {
        await scheduleDraft(variation.post!.id, { mode: 'slot', slot: days[variation.id].toISOString() });
      }
      toast.success(t('desk_idea_series_scheduled', '{{count}} posts scheduled', { count: ready.length }));
    } catch (e) {
      toast.warning((e as Error).message);
    } finally {
      await Promise.all([refresh(), reload()]);
      setBusy(false);
    }
  };

  return { days, ready, busy, scheduleReady };
};
