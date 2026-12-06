'use client';

import { useCallback } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';

// What Write reads: the /compose routes (SMA-79), a research item, a media
// file and a published post's link. One SWR hook each.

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

// A post published with Post now: its link on X once the publish is
// confirmed. Asks every 2 seconds until then.
export const usePublishedLink = (postId: string | null) => {
  const load = useLoad();
  return useSWR<{ releaseURL: string }>(
    postId ? `/posts/${encodeURIComponent(postId)}/release-url` : null,
    load,
    {
      revalidateOnFocus: false,
      refreshInterval: (data) => (data?.releaseURL ? 0 : 2000),
    }
  );
};
