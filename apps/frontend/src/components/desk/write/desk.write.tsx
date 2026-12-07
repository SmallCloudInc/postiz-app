'use client';

import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { useDeskShell } from '@gitroom/frontend/components/desk/desk.shell.context';
import { useDeskChannelId } from '@gitroom/frontend/components/desk/desk.rail';
import {
  useDeskShortcut,
  useDeskShortcutScope,
} from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskTooltip } from '@gitroom/frontend/components/desk/ui/tooltip';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { useDeskImagesEnabled } from '@gitroom/frontend/components/desk/media/desk.media.generate';
import { DeskMediaPicker } from '@gitroom/frontend/components/desk/media/desk.media.picker';
import {
  ComposeView,
  readError,
  useComposeDrafts,
  useComposeQueue,
  useComposeRefresh,
  useComposeSlots,
  useLinkedMedia,
  useQuotedText,
  useResearchItem,
  WriteMedia,
} from '@gitroom/frontend/components/desk/write/desk.write.data';
import {
  DeskWriteComposer,
  MAX_IMAGES,
  mediaFull,
  quotedPostId,
  WriteChannel,
  WritePart,
} from '@gitroom/frontend/components/desk/write/desk.write.composer';
import {
  DeskWriteIdea,
  DeskWritePreview,
  DeskWriteResearch,
} from '@gitroom/frontend/components/desk/write/desk.write.preview';
import {
  useFollowPublish,
  writeFlush,
} from '@gitroom/frontend/components/desk/write/desk.write.publishing';
import {
  useIdea,
  useIdeaImageSources,
  usePostIdea,
} from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';
import { sameWords } from '@gitroom/helpers/utils/strip.links';
import { DeskWriteList } from '@gitroom/frontend/components/desk/write/desk.write.list';
import { DeskQueueUpNext } from '@gitroom/frontend/components/desk/queue/desk.queue.up.next';
import {
  DESK_TIMEZONE,
  DeskWriteSchedule,
  formatClock,
  formatDayTime,
  formatSlotTime,
  ReplySetting,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';

interface WriteDoc {
  parts: WritePart[];
  quoteUrl: string;
  reply: ReplySetting;
}

type SaveMode = 'auto' | 'draft' | 'now' | 'next' | 'slot' | 'at';

let keys = 0;
const newPart = (text = '', media: WriteMedia[] = []): WritePart => ({
  key: `part-${++keys}`,
  text,
  media,
});
const emptyDoc = (): WriteDoc => ({ parts: [newPart()], quoteUrl: '', reply: 'everyone' });
const REPLY_SETTINGS: ReplySetting[] = ['everyone', 'following', 'mentionedUsers'];

// A saved post back in the editor. The quote comes back as its post id
// (quote_tweet_id); /i/status/<id> is a link X and quoteSettings both read.
export const docFromView = (view: ComposeView): WriteDoc => ({
  parts: view.parts.length
    ? view.parts.map((p) => newPart(p.text, p.media || []))
    : [newPart()],
  quoteUrl: view.settings?.quote_tweet_id
    ? `https://x.com/i/status/${view.settings.quote_tweet_id}`
    : '',
  reply: REPLY_SETTINGS.includes(view.settings?.who_can_reply_post)
    ? view.settings.who_can_reply_post
    : 'everyone',
});
const isEmpty = (doc: WriteDoc) =>
  doc.parts.every((p) => !p.text.trim() && !p.media.length);
// what POST /compose takes, without the mode. Empty posts in the thread
// are left out: X has nothing to post for them.
export const payload = (doc: WriteDoc) => ({
  parts: doc.parts.filter((p) => p.text.trim() || p.media.length).map((p) => ({
    text: p.text,
    media: p.media.map(({ id, path, alt }) => ({ id, path, ...(alt ? { alt } : {}) })),
  })),
  quoteUrl: doc.quoteUrl.trim() || undefined,
  settings: { who_can_reply_post: doc.reply },
});
const sameDay = (a: Date, b: Date) =>
  a.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE }) ===
  b.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE });
// the post being typed in, from the focused box
const focusedPart = () => {
  const index = (document.activeElement as HTMLElement | null)?.dataset?.writePart;
  return index === undefined ? null : +index;
};

// /write: the writing-first editor (SMA-82). His thread on the desk's channel,
// saved as a draft as he types, then queued in a slot, at a typed time, or
// published now through /compose.
export const DeskWrite: FC = () => {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const draftParam = params.get('draft');
  const researchId = params.get('research');
  // &quote=0: Research's "Write about it", the item without its quote link
  const quoteResearch = params.get('quote') !== '0';
  const mediaId = params.get('media');
  // /write?slot=<UTC slot>: Queue's "Write for this slot"; Add to queue
  // puts the post in that slot while it is free
  const slotParam = params.get('slot');
  // /write?idea=<id>&variation=<id>: an idea's variation, to make his own
  const ideaId = params.get('idea');
  const variationId = params.get('variation');
  const fetch = useFetch();
  const toast = useDeskToast();
  const refresh = useComposeRefresh();
  const followPublish = useFollowPublish();
  const user = useUser();
  const { togglePanel, panelOpen, toggleFocus } = useDeskShell();
  useDeskShortcutScope('editor');

  const { data: channelId } = useDeskChannelId();
  const { data: integrations } = useIntegrationList();
  const integration = (integrations || []).find((i: { id: string }) => i.id === channelId);
  const channel: WriteChannel = {
    name: integration?.name || user?.name || '',
    handle: integration?.display ? `@${integration.display}` : '',
    picture:
      integration?.picture && !integration.picture.includes('no-picture')
        ? integration.picture
        : null,
    stripLinks: !!integration?.stripLinks,
  };

  const drafts = useComposeDrafts();
  const queue = useComposeQueue();
  // Queue's week grid offers slots up to 4 weeks out
  const slots = useComposeSlots(slotParam ? 28 : 7);
  const research = useResearchItem(researchId);
  const idea = useIdea(variationId ? ideaId : null);
  const variation = idea.data?.variations.find((v) => v.id === variationId);
  const linkedMedia = useLinkedMedia(draftParam ? null : mediaId);

  const [doc, setDoc] = useState<WriteDoc>(emptyDoc);
  const [post, setPost] = useState<ComposeView | null>(null);
  const [status, setStatus] = useState<'new' | 'unsaved' | 'saving' | 'saved' | 'error'>('new');
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState<null | 'draft' | 'queue' | 'now'>(null);
  const [showQuote, setShowQuote] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ index: number; at: 'start' | 'end'; n: number } | null>(null);
  const [activePart, setActivePart] = useState(0);
  const [pickerFor, setPickerFor] = useState<number | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  // one number per post opened or started here, for the picker's images
  const [docNumber, setDocNumber] = useState(0);

  const docRef = useRef(doc);
  docRef.current = doc;
  const postRef = useRef(post);
  postRef.current = post;
  // the last payload the server has, to know what is unsaved
  const savedRef = useRef('');
  // saves run one after the other, so a new post is created once
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  // the post the editor holds, so its own ?draft= doesn't reload it
  const loadedRef = useRef<string | null>(null);
  // the post just queued or published, while the URL still names it
  const leavingRef = useRef<string | null>(null);
  const prefilledRef = useRef<string | null>(null);
  const mediaAddedRef = useRef<string | null>(null);
  // the variation what's in the editor was started from, whatever the URL
  // says by now, and the one of the post just sent
  const originRef = useRef<{ idea: string; variation: string } | null>(null);
  const sentRef = useRef<string | null>(null);
  const researchRef = useRef(research.data);
  researchRef.current = research.data;

  const focusPart = useCallback(
    (index: number, at: 'start' | 'end' = 'end') =>
      setFocusRequest({ index, at, n: Date.now() }),
    []
  );

  const reset = useCallback(() => {
    loadedRef.current = null;
    prefilledRef.current = null;
    mediaAddedRef.current = null;
    originRef.current = null;
    savedRef.current = '';
    // at once, so an autosave waiting behind a publish finds nothing to save
    docRef.current = emptyDoc();
    setDoc(docRef.current);
    setDocNumber((n) => n + 1);
    setPickerFor(null);
    setPost(null);
    postRef.current = null;
    setStatus('new');
    setSaveError('');
    setShowQuote(false);
    focusPart(0);
  }, [focusPart]);

  // ?draft=<postId> opens a draft or a queued post. Leaving ?draft= for
  // /write (New draft, N) starts a new one; the first save's own replace to
  // ?draft= comes from /write, so it never resets.
  const previousParam = useRef(draftParam);
  useEffect(() => {
    // startNew has already reset for the post it sent; what he typed since
    // stays
    const left =
      !!previousParam.current && !draftParam && previousParam.current !== leavingRef.current;
    previousParam.current = draftParam;
    if (!draftParam) {
      leavingRef.current = null;
      if (left) {
        reset();
      }
      return;
    }
    if (draftParam === loadedRef.current || draftParam === leavingRef.current) {
      return;
    }
    const view = [...(drafts.data?.posts || []), ...(queue.data?.posts || [])].find(
      (p) => p.postId === draftParam
    );
    if (view) {
      const loaded = docFromView(view);
      loadedRef.current = view.postId;
      originRef.current = ideaId && variationId ? { idea: ideaId, variation: variationId } : null;
      savedRef.current = JSON.stringify(payload(loaded));
      setDoc(loaded);
      setDocNumber((n) => n + 1);
      setPickerFor(null);
      setPost(view);
      setStatus('saved');
      setSaveError('');
      setShowQuote(!!loaded.quoteUrl);
      return;
    }
    if (drafts.data && queue.data) {
      toast.warning(t('desk_write_not_found', 'That post isn’t a draft or in the queue any more'));
      router.replace('/write');
    }
  }, [draftParam, drafts.data, queue.data]);

  // ?research=<id>: only the quote link is prefilled, never text
  useEffect(() => {
    const item = research.data;
    if (draftParam || !item || prefilledRef.current === item.id) {
      return;
    }
    prefilledRef.current = item.id;
    const postId = item.kind === 'post' ? item.sourcePostId : item.targetPostId;
    if (postId && quoteResearch) {
      setDoc((d) => ({
        ...d,
        quoteUrl: `https://x.com/${item.authorHandle || 'i'}/status/${postId}`,
      }));
      setShowQuote(true);
    }
  }, [research.data, draftParam]);

  // ?variation=<id>: its words and the idea's images (the first day's only,
  // in a series). Nothing is saved until he changes something. A variation he
  // already started opens his draft.
  useEffect(() => {
    if (draftParam) {
      return;
    }
    if (!variationId) {
      sentRef.current = null;
      // New draft (N) before he changed anything: its words go. Once he did,
      // his text stays, as any unsaved text does.
      if (
        originRef.current &&
        !postRef.current &&
        JSON.stringify(payload(docRef.current)) === savedRef.current
      ) {
        reset();
      }
      return;
    }
    if (
      !variation ||
      originRef.current?.variation === variation.id ||
      sentRef.current === variation.id
    ) {
      return;
    }
    if (variation.post?.state === 'DRAFT' || variation.post?.state === 'QUEUE') {
      router.replace(
        `/write?${new URLSearchParams({ draft: variation.post.id, idea: ideaId!, variation: variation.id })}`
      );
      return;
    }
    originRef.current = { idea: ideaId!, variation: variation.id };
    const media = variation.output === 'series' && variation.position ? [] : idea.data!.media;
    const started: WriteDoc = {
      ...emptyDoc(),
      parts: variation.parts.map((text, i) => newPart(text, i ? [] : media)),
    };
    savedRef.current = JSON.stringify(payload(started));
    setDoc(started);
    setDocNumber((n) => n + 1);
    setPickerFor(null);
    focusPart(0);
  }, [variation, variationId, draftParam]);
  useEffect(() => {
    if (idea.error) {
      toast.warning(t('desk_write_idea_missing', 'That idea couldn’t be found'));
    }
  }, [idea.error]);

  // ?media=<id>: Media's "Use in new post" attaches that file
  useEffect(() => {
    const media = linkedMedia.data;
    if (draftParam || !media || mediaAddedRef.current === media.id) {
      return;
    }
    mediaAddedRef.current = media.id;
    setDoc((d) => ({
      ...d,
      parts: d.parts.map((p, i) =>
        i || p.media.some((m) => m.id === media.id)
          ? p
          : { ...p, media: [...p.media, { id: media.id, path: media.path, alt: media.alt || undefined }].slice(0, MAX_IMAGES) }
      ),
    }));
  }, [linkedMedia.data, draftParam]);
  useEffect(() => {
    if (linkedMedia.error) {
      toast.warning(t('desk_write_media_missing', 'That media file couldn’t be found'));
    }
  }, [linkedMedia.error]);

  const save = useCallback(
    (mode: SaveMode, extra: Record<string, string> = {}): Promise<ComposeView | null> => {
      const run = async () => {
        const current = docRef.current;
        const existing = postRef.current;
        const body = payload(current);
        const origin = originRef.current;
        if (mode === 'auto') {
          if (isEmpty(current) || existing?.locked || JSON.stringify(body) === savedRef.current) {
            return existing;
          }
        }
        // a queued post saved with next keeps its slot and publish time
        const apiMode = mode === 'auto' ? (existing?.state === 'QUEUE' ? 'next' : 'draft') : mode;
        setStatus('saving');
        const res = await fetch('/compose', {
          method: 'POST',
          body: JSON.stringify({
            ...(existing ? { postId: existing.postId } : {}),
            ...body,
            ...(origin ? { variationId: origin.variation } : {}),
            mode: apiMode,
            ...extra,
          }),
        });
        if (!res.ok) {
          const message = await readError(res);
          setStatus('error');
          setSaveError(message);
          throw new Error(message);
        }
        const view: ComposeView = await res.json();
        savedRef.current = JSON.stringify(body);
        loadedRef.current = view.postId;
        postRef.current = view;
        setPost(view);
        setSaveError('');
        setStatus(JSON.stringify(payload(docRef.current)) === savedRef.current ? 'saved' : 'unsaved');
        if (!existing) {
          const query = new URLSearchParams({ draft: view.postId });
          if (researchId) {
            query.set('research', researchId);
          }
          if (slotParam) {
            query.set('slot', slotParam);
          }
          if (origin) {
            query.set('idea', origin.idea);
            query.set('variation', origin.variation);
          }
          router.replace(`/write?${query.toString()}`, { scroll: false });
        }
        // saving a post written from research marks the item used
        const item = researchRef.current;
        if (item && item.usedPostId !== view.postId) {
          const patched = await fetch(`/research/${encodeURIComponent(item.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'used', usedPostId: view.postId }),
          }).catch((): null => null);
          // the post itself is saved (or published) either way
          if (patched?.ok) {
            research.mutate();
          }
        }
        drafts.mutate();
        queue.mutate();
        slots.mutate();
        idea.mutate();
        return view;
      };
      const next = chain.current.then(run, run);
      chain.current = next.catch(() => undefined);
      return next;
    },
    [fetch, researchId, slotParam, router]
  );

  // Undo of a publish opens that post here: first save what is in the editor
  useEffect(() => {
    writeFlush.current = async () => {
      await save('auto');
      // and what he typed during that save
      await save('auto');
      leavingRef.current = null;
    };
    return () => {
      writeFlush.current = null;
    };
  }, [save]);

  // autosave: a moment after he stops typing
  useEffect(() => {
    if (JSON.stringify(payload(doc)) === savedRef.current) {
      // back to what the server has, e.g. a post moved down and up again
      setStatus((s) => (s === 'unsaved' ? 'saved' : s));
      return;
    }
    if (status !== 'new' || !isEmpty(doc)) {
      setStatus((s) => (s === 'saving' ? s : 'unsaved'));
    }
    if (isEmpty(doc)) {
      return;
    }
    const timer = setTimeout(() => save('auto').catch(() => undefined), 1200);
    return () => clearTimeout(timer);
  }, [doc]);

  // warn before leaving with changes the server doesn't have yet
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!isEmpty(docRef.current) && JSON.stringify(payload(docRef.current)) !== savedRef.current) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, []);

  // after a queue or a publish: a new draft, and the post just sent isn't
  // reopened (or reported missing) on its way out of the URL
  const startNew = useCallback(() => {
    leavingRef.current = postRef.current?.postId || null;
    sentRef.current = originRef.current?.variation || null;
    reset();
    router.push('/write');
  }, [reset, router]);

  const empty = isEmpty(doc);
  const queued = post?.state === 'QUEUE';
  const locked = !!post?.locked;
  // the edit rule, as POST /compose has it: Grok Bot's words don't go out
  const unedited =
    !empty && !!variation && sameWords(variation.parts, doc.parts.map((p) => p.text));
  const uneditedText = t('desk_write_unedited', 'These are still Grok Bot’s words. Change the text to schedule or publish it.');

  const nextFree = useMemo(
    () => slots.data?.slots.find((s) => s.free || (!!post && s.postId === post.postId)),
    [slots.data, post]
  );
  // the slot from ?slot=, while it is still free (or holds this post)
  const forSlot = useMemo(
    () =>
      slotParam
        ? slots.data?.slots.find(
            (s) =>
              new Date(s.slot).getTime() === new Date(slotParam).getTime() &&
              (s.free || (!!post && s.postId === post.postId))
          )
        : undefined,
    [slotParam, slots.data, post]
  );
  const queueSlot = forSlot || nextFree;

  const saveDraft = useCallback(async () => {
    if (empty || busy || locked) {
      return;
    }
    setBusy('draft');
    try {
      await save('draft');
      toast.success(
        queued
          ? t('desk_write_moved_to_drafts', 'Moved to drafts')
          : t('desk_write_draft_saved', 'Draft saved')
      );
    } catch (e) {
      toast.warning((e as Error).message);
    } finally {
      setBusy(null);
    }
  }, [empty, busy, locked, queued, save]);

  const schedule = useCallback(
    async (mode: 'next' | 'slot' | 'at', extra: Record<string, string> = {}) => {
      if (busy || locked) {
        return;
      }
      if (empty) {
        toast.warning(t('desk_write_empty', 'Write something first'));
        return;
      }
      if (unedited) {
        toast.warning(uneditedText);
        return;
      }
      setBusy('queue');
      try {
        const view = await save(mode, extra);
        if (!view) {
          return;
        }
        setScheduleOpen(false);
        const at = new Date(view.publishDate);
        const slot = view.slot ? new Date(view.slot) : at;
        const day = sameDay(slot, new Date())
          ? ''
          : `${slot.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE, weekday: 'short' })} `;
        toast.success(
          mode === 'at'
            ? t('desk_write_scheduled_for', 'Scheduled for {{time}} ET, exactly', { time: formatDayTime(at) })
            : t('desk_write_queued', '{{day}}{{slot}} slot · posts ≈{{time}}', {
                day,
                slot: formatSlotTime(slot),
                time: formatClock(at),
              }),
          {
            label: t('desk_write_open', 'Open'),
            run: () => router.push(`/write?draft=${encodeURIComponent(view.postId)}`),
          }
        );
        startNew();
      } catch (e) {
        toast.warning((e as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [busy, locked, empty, unedited, save, startNew, router]
  );
  const addToQueue = useCallback(
    () => (forSlot ? schedule('slot', { slot: forSlot.slot }) : schedule('next')),
    [schedule, forSlot]
  );

  // Publish: queued for now with a short hold for Undo. The toast follows
  // the post from there, the editor is free for the next one.
  const publishing = useRef(false);
  const publishNow = useCallback(async () => {
    // not from under an open dialog, and once for a double press
    if (publishing.current || busy || empty || locked || scheduleOpen || pickerFor !== null) {
      return;
    }
    if (unedited) {
      toast.warning(uneditedText);
      return;
    }
    publishing.current = true;
    setBusy('now');
    try {
      const view = await save('now');
      if (view) {
        followPublish(view);
        refresh();
        startNew();
      }
    } catch (e) {
      toast.warning((e as Error).message);
    } finally {
      publishing.current = false;
      setBusy(null);
    }
  }, [busy, empty, locked, unedited, scheduleOpen, pickerFor, save, followPublish, refresh, startNew]);

  const updatePart = useCallback(
    (index: number, change: (part: WritePart) => WritePart) =>
      setDoc((d) => ({ ...d, parts: d.parts.map((p, i) => (i === index ? change(p) : p)) })),
    []
  );
  const addPart = useCallback(
    (after: number) => {
      setDoc((d) => {
        const parts = [...d.parts];
        parts.splice(after + 1, 0, newPart());
        return { ...d, parts };
      });
      focusPart(after + 1, 'start');
    },
    [focusPart]
  );
  const removePart = useCallback(
    (index: number) => {
      setDoc((d) => (d.parts.length > 1 ? { ...d, parts: d.parts.filter((_, i) => i !== index) } : d));
      focusPart(Math.max(0, index - 1));
    },
    [focusPart]
  );
  const movePart = useCallback(
    (from: number, to: number) => {
      setDoc((d) => {
        if (to < 0 || to >= d.parts.length) {
          return d;
        }
        const parts = [...d.parts];
        const [moved] = parts.splice(from, 1);
        parts.splice(to, 0, moved);
        return { ...d, parts };
      });
      focusPart(to);
    },
    [focusPart]
  );

  const openSchedule = useCallback(() => {
    if (unedited) {
      toast.warning(uneditedText);
    } else if (!locked) {
      setScheduleOpen(true);
    }
  }, [locked, unedited]);
  const toggleQuote = useCallback(() => {
    setShowQuote(true);
    setTimeout(() => document.querySelector<HTMLInputElement>('[data-write-quote]')?.focus(), 0);
  }, []);

  // Global: the post as a whole
  useDeskShortcut('mod+s', saveDraft, {
    description: t('desk_shortcut_save_draft', 'Save draft'),
    allowInInputs: true,
  });
  useDeskShortcut('mod+enter', addToQueue, {
    description: t('desk_shortcut_add_to_queue', 'Add to queue (outside the editor)'),
  });
  useDeskShortcut('mod+alt+enter', addToQueue, {
    description: t('desk_shortcut_next_slot', 'Schedule in the next free slot'),
    allowInInputs: true,
  });
  useDeskShortcut('s', openSchedule, {
    description: t('desk_shortcut_pick_slot', 'Pick a slot or a time'),
  });
  useDeskShortcut('mod+shift+enter', publishNow, {
    description: t('desk_shortcut_post_now', 'Publish now'),
    allowInInputs: true,
  });
  // Editor: the post being typed in
  useDeskShortcut(
    'mod+enter',
    () => {
      const index = focusedPart();
      if (index !== null && !locked) {
        addPart(index);
      }
    },
    {
      description: t('desk_shortcut_add_part', 'Add a post to the thread'),
      group: 'editor',
      scope: 'editor',
      allowInInputs: true,
    }
  );
  useDeskShortcut(
    'alt+up',
    () => {
      const index = focusedPart();
      if (index !== null && index > 0) {
        movePart(index, index - 1);
      }
    },
    {
      description: t('desk_shortcut_move_up', 'Move the post up'),
      group: 'editor',
      scope: 'editor',
      allowInInputs: true,
    }
  );
  useDeskShortcut(
    'alt+down',
    () => {
      const index = focusedPart();
      if (index !== null) {
        movePart(index, index + 1);
      }
    },
    {
      description: t('desk_shortcut_move_down', 'Move the post down'),
      group: 'editor',
      scope: 'editor',
      allowInInputs: true,
    }
  );
  const pickMedia = (index: number) => {
    if (mediaFull(doc.parts[index])) {
      toast.warning(t('desk_write_media_full', 'This post is full: up to 4 images or 1 video on X'));
      return;
    }
    setPickerFor(index);
  };
  useDeskShortcut('alt+i', () => !locked && pickMedia(focusedPart() ?? activePart), {
    description: t('desk_shortcut_add_image', 'Add an image to the post'),
    group: 'editor',
    scope: 'editor',
    allowInInputs: true,
  });
  useDeskShortcut('alt+q', toggleQuote, {
    description: t('desk_shortcut_quote', 'Quote a post'),
    group: 'editor',
    scope: 'editor',
    allowInInputs: true,
  });

  const statusText = locked
    ? t('desk_write_locked', 'Publishing now, it can’t change')
    : status === 'saving'
    ? t('desk_write_saving', 'Saving…')
    : status === 'error'
    ? t('desk_write_not_saved', 'Not saved: {{message}}', { message: saveError })
    : status === 'unsaved'
    ? t('desk_write_unsaved', 'Unsaved')
    : status === 'saved'
    ? queued && post?.slot
      ? t('desk_write_queued_for', 'Queued · {{time}} ET', { time: formatDayTime(new Date(post.slot)) })
      : t('desk_write_saved', 'Saved')
    : '';

  // What Generate draws from: the post the image goes on, the rest of its
  // thread, the post it quotes, and the idea it was started from. The last two
  // are read while the picker is open.
  const imageSources = useIdeaImageSources();
  const readingSources = useDeskImagesEnabled() && pickerFor !== null;
  const quoteKey = (readingSources && quotedPostId(doc.quoteUrl)) || null;
  const quote = useQuotedText(quoteKey);
  const postIdeaKey = readingSources && !variation && post ? post.postId : null;
  const postIdea = usePostIdea(postIdeaKey);
  const imageIdea = variation ? idea.data : postIdeaKey ? postIdea.data?.idea : null;
  const threadTexts = doc.parts.filter((p, i) => i !== pickerFor && p.text.trim()).map((p) => p.text.trim());
  const imageContext = {
    scope: String(docNumber),
    title: imageIdea
      ? t('desk_generate_from_post_idea', 'Based on this post and its idea')
      : t('desk_generate_from_post', 'Based on this post'),
    sources: [
      { kind: 'post' as const, texts: [doc.parts[pickerFor ?? 0]?.text.trim() || ''].filter(Boolean) },
      { kind: 'thread' as const, label: t('desk_generate_thread', 'Thread'), texts: threadTexts },
      {
        kind: 'quote' as const,
        label: t('desk_write_quote', 'Quote'),
        texts: quoteKey && quote.data?.text ? [quote.data.text] : [],
      },
      ...(imageIdea ? imageSources(imageIdea, t('desk_generate_idea', 'Idea')) : []),
    ],
    loading:
      (!!quoteKey && !quote.data && !quote.error) || (!!postIdeaKey && !postIdea.data && !postIdea.error),
    hint:
      quoteKey && !quote.data?.text
        ? t('desk_generate_no_quote', 'The quoted post couldn’t be read, so it isn’t used.')
        : undefined,
  };

  const replySetting = (reply: ReplySetting) => setDoc((d) => ({ ...d, reply }));

  return (
    <DeskPage
      crumb
      title={
        <span className="inline-flex items-center gap-[10px]">
          <span>{t('desk_nav_write', 'Write')}</span>
          <span
            role="status"
            className={
              status === 'error'
                ? 'text-desk-danger font-[600] max-w-[140px] sm:max-w-[360px] truncate'
                : 'hidden sm:inline text-desk-muted font-[500]'
            }
          >
            {statusText}
          </span>
        </span>
      }
      width={600}
      panelLabel={t('desk_write_preview_label', 'Preview on X')}
      rail={<DeskWriteList current={post?.postId || null} />}
      panel={
        <>
          {!!research.data && <DeskWriteResearch item={research.data} />}
          {!!idea.data && !!variation && <DeskWriteIdea idea={idea.data} variation={variation} />}
          <DeskWritePreview parts={doc.parts} quoteUrl={doc.quoteUrl} channel={channel} />
          <DeskQueueUpNext current={post?.postId || null} />
        </>
      }
      actions={
        <>
          <DeskTooltip content={t('desk_shortcut_save_draft', 'Save draft')} shortcut="⌘S" describe={false}>
            <DeskButton
              variant="ghost"
              className="hidden sm:inline-flex"
              disabled={empty || locked}
              loading={busy === 'draft'}
              onClick={saveDraft}
            >
              {queued ? t('desk_write_move_to_drafts', 'Move to drafts') : t('desk_write_save_draft', 'Save draft')}
            </DeskButton>
          </DeskTooltip>
          <div className="inline-flex">
            <DeskTooltip content={t('desk_write_schedule_hint', 'Pick a slot or type a time')} shortcut="S" describe={false}>
              <DeskButton
                variant="primary"
                className="rounded-e-none"
                disabled={empty || locked || unedited}
                onClick={openSchedule}
              >
                {t('desk_write_schedule', 'Schedule')}
              </DeskButton>
            </DeskTooltip>
            <DeskTooltip
              content={
                <span className="flex flex-col items-start gap-[2px] py-[2px]">
                  <span className="font-[700]">
                    {forSlot
                      ? t('desk_write_this_slot', 'The slot you picked')
                      : t('desk_write_next_free_slot', 'Next free slot')}
                  </span>
                  <span className="font-[500]">
                    {queueSlot
                      ? `${formatDayTime(new Date(queueSlot.slot))} (America › Toronto)`
                      : t('desk_write_no_free_slot', 'No free slot in the next 7 days')}
                  </span>
                  <span className="font-[500] opacity-80">
                    {t('desk_write_jitter', 'A few minutes of jitter are added on top.')}
                  </span>
                </span>
              }
              shortcut="⌘⌥↵"
            >
              <DeskButton
                variant="primary"
                aria-label={t('desk_write_add_next_slot', 'Add to queue in the next free slot')}
                disabled={empty || locked || unedited}
                loading={busy === 'queue'}
                onClick={addToQueue}
                className="w-[34px] !px-0 rounded-s-none shadow-[inset_1px_0_0_rgba(255,255,255,0.35)]"
              >
                <DeskIcon name="arrow" />
              </DeskButton>
            </DeskTooltip>
          </div>
          <DeskTooltip content={t('desk_shortcut_post_now', 'Publish now')} shortcut="⌘⇧↵" describe={false}>
            <DeskButton disabled={empty || locked || unedited} loading={busy === 'now'} onClick={publishNow}>
              {t('desk_write_publish', 'Publish')}
            </DeskButton>
          </DeskTooltip>
          <span aria-hidden="true" className="hidden lg:block w-px h-[20px] bg-desk-border mx-[2px]" />
          <DeskTooltip content={t('desk_write_preview_label', 'Preview on X')} shortcut="]" describe={false}>
            <DeskIconButton
              icon="eye"
              className="hidden lg:inline-flex"
              active={panelOpen}
              aria-pressed={panelOpen}
              label={t('desk_write_preview_label', 'Preview on X')}
              onClick={togglePanel}
            />
          </DeskTooltip>
        </>
      }
    >
      <h1 className="sr-only">{t('desk_nav_write', 'Write')}</h1>
      {!channelId && channelId !== undefined && (
        <p role="alert" className="mb-[16px] px-[12px] py-[8px] rounded-[8px] bg-desk-warning-soft text-desk-warning text-[13px] font-[600]">
          {t('desk_write_no_channel', 'The desk has no channel yet (GROWTH_DESK_INTEGRATION_ID), so nothing can be saved.')}
        </p>
      )}
      {!!slotParam && !queued && !!slots.data && (
        <p role="status" className="mb-[16px] px-[12px] py-[8px] rounded-[8px] bg-desk-accent-soft text-desk-accent text-[13px] font-[600]">
          {forSlot
            ? t('desk_write_for_slot', 'Writing for the {{slot}} slot. Add to queue (⌘⌥↵) puts it there.', {
                slot: formatDayTime(new Date(forSlot.slot)),
              })
            : t('desk_write_slot_gone', 'The slot you picked is taken or has passed; Add to queue uses the next free slot.')}
        </p>
      )}
      {unedited && (
        <p role="status" className="mb-[16px] px-[12px] py-[8px] rounded-[8px] bg-desk-accent-soft text-desk-accent text-[13px] font-[600]">
          {uneditedText}
        </p>
      )}
      {locked && (
        <p role="status" className="mb-[16px] px-[12px] py-[8px] rounded-[8px] bg-desk-accent-soft text-desk-accent text-[13px] font-[600]">
          {t('desk_write_locked_note', 'This post is due in under 2 minutes and is being published. It can’t be edited now.')}
        </p>
      )}
      <DeskWriteComposer
        parts={doc.parts}
        quoteUrl={doc.quoteUrl}
        showQuote={showQuote}
        channel={channel}
        readOnly={locked || busy === 'now'}
        onText={(index, text) => updatePart(index, (p) => ({ ...p, text }))}
        onAddPart={addPart}
        onRemovePart={removePart}
        onMovePart={movePart}
        onPickMedia={setPickerFor}
        onRemoveMedia={(index, id) => updatePart(index, (p) => ({ ...p, media: p.media.filter((m) => m.id !== id) }))}
        onAlt={(index, id, alt) =>
          updatePart(index, (p) => ({
            ...p,
            media: p.media.map((m) => (m.id === id ? { ...m, alt: alt || undefined } : m)),
          }))
        }
        onQuoteUrl={(quoteUrl) => setDoc((d) => ({ ...d, quoteUrl }))}
        onFocusPart={setActivePart}
        focusRequest={focusRequest}
      />

      {!locked && (
        <div className="sticky bottom-[20px] mt-[24px] flex justify-center pointer-events-none">
          <div
            role="toolbar"
            aria-label={t('desk_write_toolbar', 'Write')}
            className="pointer-events-auto flex items-center gap-[2px] px-[8px] py-[6px] rounded-full bg-desk-bg shadow-[var(--desk-shadow-lg),0_0_0_1px_var(--desk-border)]"
          >
            <DeskTooltip content={t('desk_shortcut_quote', 'Quote a post')} shortcut="⌥Q" describe={false}>
              <DeskButton variant="ghost" size="sm" onClick={toggleQuote}>
                <DeskIcon name="quote" size={14} />
                {t('desk_write_quote', 'Quote')}
              </DeskButton>
            </DeskTooltip>
            <DeskTooltip content={t('desk_shortcut_add_image', 'Add an image to the post')} shortcut="⌥I" describe={false}>
              <DeskIconButton
                size="sm"
                icon="media"
                label={t('desk_shortcut_add_image', 'Add an image to the post')}
                onClick={() => pickMedia(activePart)}
              />
            </DeskTooltip>
            <span aria-hidden="true" className="w-px h-[18px] bg-desk-border mx-[4px]" />
            <DeskTooltip content={t('desk_shortcut_add_part', 'Add a post to the thread')} shortcut="⌘↵" describe={false}>
              <DeskButton variant="ghost" size="sm" onClick={() => addPart(doc.parts.length - 1)}>
                <DeskIcon name="plus" size={14} />
                {t('desk_write_add_post', 'Add post')}
              </DeskButton>
            </DeskTooltip>
            <DeskTooltip content={t('desk_shortcut_focus', 'Focus mode')} shortcut="⌘." describe={false}>
              <DeskIconButton size="sm" icon="focus" label={t('desk_shortcut_focus', 'Focus mode')} onClick={toggleFocus} />
            </DeskTooltip>
          </div>
        </div>
      )}

      <DeskMediaPicker
        open={pickerFor !== null}
        generate={imageContext}
        onClose={() => setPickerFor(null)}
        max={Math.max(1, MAX_IMAGES - (pickerFor !== null ? doc.parts[pickerFor]?.media.length || 0 : 0))}
        limitHint={t('desk_media_picker_x_limit', 'up to 4 images or 1 video on X')}
        onSelect={(picked) => {
          if (pickerFor === null) {
            return;
          }
          const index = pickerFor;
          updatePart(index, (p) => ({
            ...p,
            media: [
              ...p.media,
              ...picked
                .filter((m) => !p.media.some((x) => x.id === m.id))
                .map((m) => ({ id: m.id, path: m.path, alt: m.alt || undefined })),
            ].slice(0, MAX_IMAGES),
          }));
          focusPart(index);
        }}
      />

      <DeskWriteSchedule
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        slots={slots.data?.slots}
        slotsLoading={slots.isLoading}
        queue={queue.data?.posts || []}
        postId={post?.postId || null}
        busy={busy === 'queue'}
        onNext={() => schedule('next')}
        onSlot={(slot) => schedule('slot', { slot })}
        onAt={(at) => schedule('at', { publishAt: at.toISOString() })}
        reply={doc.reply}
        onReply={replySetting}
        onPreview={() => {
          setScheduleOpen(false);
          if (!panelOpen) {
            togglePanel();
          }
        }}
        channel={{ name: channel.name, handle: channel.handle, picture: channel.picture }}
        bestTime={null}
      />
    </DeskPage>
  );
};
