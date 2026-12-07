'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { DeskImageSource } from '@gitroom/frontend/components/desk/media/desk.media.generate';
import {
  ComposeView,
  readError,
  useLoad,
  WriteMedia,
} from '@gitroom/frontend/components/desk/write/desk.write.data';

// What the Ideas pages read and change: the /ideas routes (SMA-105)

export type IdeaStatus = 'unassigned' | 'todo' | 'in_progress' | 'done';

export interface IdeaRequest {
  id: string;
  status: 'open' | 'done' | 'cancelled';
  message: string | null;
  requestedAt: string;
}

export type IdeaOutput = 'single' | 'series' | 'thread';
export type IdeaTemplate =
  | 'build_log'
  | 'numbered_setup'
  | 'before_after'
  | 'hot_take'
  | 'lessons_list'
  | 'hook_article'
  | 'series'
  | 'thread';

export interface Idea {
  id: string;
  title: string;
  body: string;
  status: IdeaStatus;
  position: number;
  labels: string[];
  media: WriteMedia[];
  notesRequest: (IdeaRequest & { guidance: string | null }) | null;
  variationsRequest: (IdeaRequest & { template: IdeaTemplate; direction: string | null }) | null;
}

export interface IdeaSummary extends Idea {
  noteCount: number;
  variationCount: number;
  // of the posts made from its variations
  postStates: ComposeView['state'][];
}

export interface IdeaNote {
  id: string;
  author: 'bot' | 'me';
  requestId: string | null;
  guidance: string | null;
  kind: string | null;
  text: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  included: boolean;
}

// a starting point Grok Bot wrote, never a post
export interface IdeaVariation {
  id: string;
  requestId: string;
  template: IdeaTemplate;
  output: IdeaOutput;
  angle: string;
  parts: string[];
  outline: string | null;
  caution: string | null;
  position: number;
  // the desk post he made from it, with his text
  post: {
    id: string;
    state: ComposeView['state'];
    publishDate: string;
    releaseURL: string | null;
    parts: string[];
    edited: boolean;
  } | null;
}

export interface IdeaDetail extends Idea {
  notes: IdeaNote[];
  variations: IdeaVariation[];
}

// the newest request's variations of one kind, in order
export const latestVariations = (idea: IdeaDetail, output: IdeaOutput) => {
  const all = idea.variations.filter((variation) => variation.output === output);
  return all.filter((variation) => variation.requestId === all[0].requestId);
};

// a request with no answer after this long can be sent again, as
// IDEA_NO_ANSWER_MINUTES in IdeasService
const NO_ANSWER_MS = 15 * 60000;
// how often the pages look for Grok Bot's answer while a request is open
const POLL_MS = 10000;

export const isWaiting = (request: IdeaRequest | null) =>
  request?.status === 'open';
// waiting for notes or variations
export const isBusy = (idea?: Idea) =>
  !!idea && (isWaiting(idea.notesRequest) || isWaiting(idea.variationsRequest));
export const isUnanswered = (request: IdeaRequest | null) =>
  isWaiting(request) &&
  Date.now() - new Date(request!.requestedAt).getTime() > NO_ANSWER_MS;

// renders again every 15 seconds while a request is open, so "asked 3 min
// ago" and the no-answer state stay current
export const useWaitingClock = (waiting: boolean) => {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!waiting) {
      return;
    }
    const timer = setInterval(() => tick((n) => n + 1), 15000);
    return () => clearInterval(timer);
  }, [waiting]);
};

export const useIdeaColumns = () => {
  const t = useT();
  return useMemo(
    (): { status: IdeaStatus; label: string }[] => [
      { status: 'unassigned', label: t('desk_ideas_unassigned', 'Unassigned') },
      { status: 'todo', label: t('desk_ideas_todo', 'To do') },
      { status: 'in_progress', label: t('desk_ideas_in_progress', 'In progress') },
      { status: 'done', label: t('desk_ideas_done', 'Done') },
    ],
    [t]
  );
};

export const useIdeas = () => {
  const load = useLoad();
  return useSWR<{ ideas: IdeaSummary[] }>('/ideas', load, {
    refreshInterval: (data) =>
      data?.ideas.some(isBusy) ? POLL_MS : 0,
  });
};

// null: none to read
export const useIdea = (id: string | null) => {
  const load = useLoad();
  return useSWR<IdeaDetail>(id ? `/ideas/${encodeURIComponent(id)}` : null, load, {
    refreshInterval: (data) => (isBusy(data) ? POLL_MS : 0),
  });
};

// the idea a post was started from, null when there is none
export const usePostIdea = (postId: string | null) => {
  const load = useLoad();
  return useSWR<{ idea: Pick<IdeaDetail, 'id' | 'title' | 'body' | 'notes'> | null }>(
    postId ? `/ideas/post/${encodeURIComponent(postId)}` : null,
    load
  );
};

// what Generate in the image picker draws from: the idea's text and its
// ticked notes, never their sources
export const useIdeaImageSources = () => {
  const t = useT();
  return useCallback(
    (idea: Pick<IdeaDetail, 'title' | 'body' | 'notes'>, label?: string): DeskImageSource[] => {
      const notes = idea.notes.filter((note) => note.included).map((note) => note.text);
      return [
        { kind: 'idea', label, texts: [`${idea.title}\n${idea.body}`.trim()].filter(Boolean) },
        {
          kind: 'note',
          label:
            notes.length === 1
              ? t('desk_generate_note', '1 note')
              : t('desk_generate_notes', '{{count}} notes', { count: notes.length }),
          texts: notes,
        },
      ];
    },
    [t]
  );
};

// One change through the /ideas routes. A refusal shows its message and
// returns null.
export const useIdeaChange = () => {
  const fetch = useFetch();
  const toast = useDeskToast();
  return useCallback(
    async (method: string, path: string, body?: object) => {
      try {
        const res = await fetch(`/ideas${path}`, {
          method,
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        if (!res.ok) {
          toast.warning(await readError(res));
          return null;
        }
        return await res.json();
      } catch (e) {
        toast.warning((e as Error).message);
        return null;
      }
    },
    [fetch, toast.warning]
  );
};
