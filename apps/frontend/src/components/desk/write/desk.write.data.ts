'use client';

import { useCallback, useEffect, useRef } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';

// What Write reads: the /compose routes (SMA-79), a research item and a media
// file. One SWR hook each.

export interface WriteMedia {
  id: string;
  path: string;
  alt?: string;
  thumbnail?: string;
}

// a desk post as GET /compose/drafts, /compose/queue and POST /compose
// return it
export interface ComposeView {
  postId: string;
  group: string;
  state: 'DRAFT' | 'QUEUE' | 'PUBLISHED' | 'ERROR';
  cardStatus: string | null;
  slot: string | null;
  slotET: string | null;
  publishDate: string;
  locked: boolean;
  settings: Record<string, any>;
  parts: { postId: string; text: string; media: WriteMedia[] }[];
  updatedAt: string;
}

// a post going out, as GET /compose/publishing returns it
export interface PublishingView extends ComposeView {
  status: 'queued' | 'sending' | 'posted' | 'failed';
  // still in its hold, so Undo works
  undo: boolean;
  releaseURL: string | null;
  error: string | null;
}

export interface ComposeSlot {
  date: string;
  time: string;
  slot: string;
  free: boolean;
  postId: string | null;
  state: string | null;
}

export interface ResearchItem {
  id: string;
  kind: 'post' | 'reply';
  date: string;
  status: 'new' | 'used' | 'dismissed';
  usedPostId: string | null;
  topic?: string;
  sourceUrl?: string;
  sourcePostId?: string;
  targetPostId?: string;
  threadUrl?: string;
  authorHandle?: string;
  authorFollowers?: number | null;
  whyFits?: string;
  pointer?: string;
  metrics?: Record<string, number> | null;
  medianMultiple?: number | null;
  formatShape?: string | null;
  material?: string | null;
  suggestedType?: string | null;
  suggestedSlot?: string | null;
}

// A failed request is an error for SWR, with the API's message, never an
// empty list.
export const readError = async (res: Response) => {
  const body = await res.json().catch(() => null);
  const message = Array.isArray(body?.message)
    ? body.message.join(', ')
    : body?.message;
  return typeof message === 'string' && message
    ? message
    : `The request failed (${res.status})`;
};

export const useLoad = () => {
  const fetch = useFetch();
  return useCallback(
    async (path: string) => {
      const res = await fetch(path);
      if (!res.ok) {
        throw new Error(await readError(res));
      }
      return res.json();
    },
    [fetch]
  );
};

export const useComposeDrafts = () => {
  const load = useLoad();
  return useSWR<{ posts: ComposeView[] }>('/compose/drafts', load, {
    revalidateOnFocus: false,
  });
};

export const useComposeQueue = () => {
  const load = useLoad();
  return useSWR<{ posts: ComposeView[] }>('/compose/queue', load, {
    revalidateOnFocus: false,
  });
};

// the slots of today and the days after it (today plus 6 by default, up
// to 28), each free or with the post in it
export const useComposeSlots = (days = 7) => {
  const load = useLoad();
  return useSWR<{ timezone: string; slots: ComposeSlot[] }>(
    `/compose/slots?days=${days}`,
    load,
    { revalidateOnFocus: false }
  );
};

// Reloads every /compose read (drafts, queue, the slots of any range), so a
// change made on one desk page shows on the others.
export const useComposeRefresh = () => {
  const { mutate } = useSWRConfig();
  return useCallback(
    () =>
      mutate(
        (key) => typeof key === 'string' && key.startsWith('/compose/')
      ),
    [mutate]
  );
};

// The posts going out, just posted or failed. Read every second while one is
// on its way, else every 10; a change of status reloads the other /compose
// reads.
export const useComposePublishing = () => {
  const load = useLoad();
  const refresh = useComposeRefresh();
  const swr = useSWR<{ posts: PublishingView[] }>('/compose/publishing', load, {
    // shorter than the interval, or every other read is skipped
    dedupingInterval: 500,
    refreshInterval: (data) =>
      data?.posts.some((p) => p.status === 'queued' || p.status === 'sending')
        ? 1000
        : 10000,
  });
  const statuses = swr.data?.posts.map((p) => `${p.postId}:${p.status}`).join();
  const previous = useRef(statuses);
  useEffect(() => {
    if (previous.current !== undefined && previous.current !== statuses) {
      refresh();
    }
    previous.current = statuses;
  }, [statuses, refresh]);
  return swr;
};

// the research item Write was opened from (/write?research=<id>)
export const useResearchItem = (id: string | null) => {
  const load = useLoad();
  return useSWR<ResearchItem>(
    id ? `/research/${encodeURIComponent(id)}` : null,
    load,
    { revalidateOnFocus: false }
  );
};

// the post ideas of one ET day, every status (/research?date=). Read again
// when the tab gets focus, for Social's push and for posts saved elsewhere.
export const useResearchDay = (date: string) => {
  const load = useLoad();
  return useSWR<{ items: ResearchItem[]; nextCursor: string | null }>(
    `/research?kind=post&date=${date}`,
    load
  );
};

// A post's stored link on X, empty while it has none (a draft, a post still
// publishing, a failed or a deleted one). Read again when the tab gets focus.
export const useReleaseLink = (postId: string | null) => {
  const load = useLoad();
  return useSWR<{ releaseURL: string }>(
    postId ? `/posts/${encodeURIComponent(postId)}/release-url` : null,
    load
  );
};

// the text of the post a draft quotes, for Generate in the image picker; null
// when it can't be read
export const useQuotedText = (postId: string | null) => {
  const load = useLoad();
  return useSWR<{ text: string | null }>(
    postId ? `/desk-images/quote/${encodeURIComponent(postId)}` : null,
    load,
    { revalidateOnFocus: false }
  );
};

// the media file Write was opened with (/write?media=<id>, from Media's
// "Use in new post")
export const useLinkedMedia = (id: string | null) => {
  const load = useLoad();
  return useSWR<WriteMedia & { name: string; status?: string }>(
    id ? `/media/${encodeURIComponent(id)}/status` : null,
    load,
    { revalidateOnFocus: false }
  );
};
