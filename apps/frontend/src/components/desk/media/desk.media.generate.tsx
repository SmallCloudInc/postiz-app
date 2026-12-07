'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { DeskMediaItem } from '@gitroom/frontend/components/desk/media/desk.media.grid';
import { readError, useLoad } from '@gitroom/frontend/components/desk/write/desk.write.data';

// Generate in the media picker (SMA-86), on the /desk-images routes

// one line of the context: what is shown is what is sent
export interface DeskImageSource {
  kind: 'post' | 'thread' | 'quote' | 'idea' | 'note';
  label?: string;
  texts: string[];
}

// what the images are drawn from, given by the page that opens the picker
export interface DeskImageContext {
  // what they are for: another one clears the images of the last
  scope: string;
  title: string;
  sources: DeskImageSource[];
  // part of it is still being read
  loading?: boolean;
  // such as a part that couldn't be read
  hint?: string;
}

interface DeskImageRun {
  total: number;
  images: DeskMediaItem[];
  failed: number;
  done: boolean;
}

const IMAGES = 3;
const POLL_MS = 2000;
// longer than RUN_MS in DeskImagesService, for a backend that stopped answering
const GIVE_UP_MS = 5 * 60000;

// false while MAGPIE_IMAGE_URL is unset
export const useDeskImagesEnabled = () => {
  const load = useLoad();
  const { data } = useSWR<{ enabled: boolean }>('/desk-images', load, {
    revalidateOnFocus: false,
  });
  return !!data?.enabled;
};

// not inline: SWR starts its wait again when the function changes, so typing
// would hold the images back
const runInterval = (run?: DeskImageRun) => (run?.done ? 0 : POLL_MS);
const useDeskImageRun = (id: string | null) => {
  const load = useLoad();
  return useSWR<DeskImageRun>(id ? `/desk-images/${id}` : null, load, {
    refreshInterval: runInterval,
    // he may wait in another tab
    refreshWhenHidden: true,
    dedupingInterval: 500,
    errorRetryInterval: POLL_MS,
  });
};

// The state of the Generate tab. It lives in the picker, which stays mounted
// while it is closed, so a run goes on and its images are there when the
// picker opens again.
export const useDeskImages = (open: boolean, context?: DeskImageContext) => {
  const t = useT();
  const fetch = useFetch();
  const toast = useDeskToast();
  const [prompt, setPrompt] = useState('');
  const [images, setImages] = useState<DeskMediaItem[]>([]);
  const [problem, setProblem] = useState('');
  const [starting, setStarting] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const { data: run, mutate: readRun } = useDeskImageRun(runId);
  const busy = starting || !!runId;
  const scope = context?.scope;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  useEffect(() => {
    setPrompt('');
    setImages([]);
    setProblem('');
    setStarting(false);
    setRunId(null);
  }, [scope]);

  const fail = useCallback(
    (message: string) => {
      setStarting(false);
      setRunId(null);
      setProblem(message);
      toast.warning(message);
    },
    [toast.warning]
  );
  const failed = t('desk_generate_failed', 'Couldn’t generate the images. Try again.');

  const sent = (context?.sources || []).flatMap(({ kind, texts }) => texts.map((text) => ({ kind, text })));
  const ready = !busy && !context?.loading && (!!sent.length || !!prompt.trim());

  const start = async () => {
    if (!ready) {
      return;
    }
    setProblem('');
    setStarting(true);
    try {
      const res = await fetch('/desk-images', {
        method: 'POST',
        body: JSON.stringify({ context: sent, prompt }),
      });
      const message = res.ok ? '' : await readError(res);
      const id = res.ok ? (await res.json()).id : null;
      // he went on to another post meanwhile
      if (scopeRef.current !== scope) {
        return;
      }
      if (!id) {
        fail(message);
        return;
      }
      setRunId(id);
      setStarting(false);
    } catch {
      if (scopeRef.current === scope) {
        fail(failed);
      }
    }
  };

  useEffect(() => {
    if (!runId || !run?.done) {
      return;
    }
    if (!run.images.length) {
      // the last images stay
      fail(failed);
      return;
    }
    setImages(run.images);
    setRunId(null);
    if (run.failed) {
      const message = t('desk_generate_some_failed', '{{failed}} of {{total}} images couldn’t be generated', {
        failed: run.failed,
        total: run.total,
      });
      setProblem(message);
      toast.warning(message);
    } else if (!open) {
      toast.success(t('desk_generate_ready', 'Your images are ready, open Add image to pick one'));
    }
  }, [runId, run]);

  useEffect(() => {
    if (!runId) {
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      // one last look, e.g. after the computer slept
      const last = await readRun().catch((): undefined => undefined);
      if (active && !last?.done) {
        fail(failed);
      }
    }, GIVE_UP_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [runId]);

  return {
    prompt,
    setPrompt,
    // of the run going on, as they come in
    images: busy ? run?.images || [] : images,
    // still being drawn
    pending: busy ? IMAGES - (run ? run.images.length + run.failed : 0) : 0,
    problem,
    busy,
    ready,
    start,
  };
};

export const DeskMediaGenerate: FC<{
  context: DeskImageContext;
  generate: ReturnType<typeof useDeskImages>;
  picked: DeskMediaItem[];
  onToggle: (media: DeskMediaItem) => void;
  onGenerate: () => void;
}> = ({ context, generate, picked, onToggle, onGenerate }) => {
  const t = useT();
  const mediaDirectory = useMediaDirectory();
  const { prompt, setPrompt, images, pending, problem, busy, ready } = generate;
  const sources = context.sources.filter((source) => source.texts.length);

  return (
    <div className="h-[min(440px,50vh)] overflow-y-auto -mx-[24px] px-[24px] pt-[4px] pb-[8px] flex flex-col gap-[16px]">
      <section aria-label={context.title} className="flex flex-col gap-[8px]">
        <h3 className="text-[12px] leading-[16px] font-[700] tracking-[0.04em] uppercase text-desk-muted">
          {context.title}
        </h3>
        <div className="px-[12px] py-[10px] flex flex-col gap-[6px] rounded-[8px] bg-desk-surface">
          {sources.map(({ kind, label, texts }) => (
            <div key={kind} data-image-source={kind} className="min-w-0 flex items-center gap-[10px]">
              {!!label && <DeskBadge tone="accent">{label}</DeskBadge>}
              <span
                className={clsx(
                  'min-w-0 truncate font-[500]',
                  label ? 'text-[13px] leading-[18px] text-desk-muted' : 'text-[14px] leading-[20px] text-desk-text'
                )}
              >
                {texts.join('\n').replace(/\s*\n\s*/g, ' · ')}
              </span>
            </div>
          ))}
          {!sources.length && !context.loading && (
            <span className="text-[14px] leading-[20px] font-[500] text-desk-muted">
              {t('desk_generate_empty', 'Nothing written yet. Describe the image you want.')}
            </span>
          )}
          {(context.loading || !!context.hint) && (
            <span className="text-[13px] leading-[18px] font-[500] text-desk-muted">
              {context.loading ? t('desk_generate_reading', 'Reading the rest…') : context.hint}
            </span>
          )}
        </div>
      </section>
      <div className="flex items-center gap-[8px]">
        <DeskInput
          className="flex-1 min-w-0"
          aria-label={t('desk_generate_prompt', 'Describe the image you want (optional)')}
          placeholder={t('desk_generate_prompt_placeholder', 'Optional: describe the image you want')}
          value={prompt}
          maxLength={1000}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            // ⌘↵ adds the selection, as everywhere in the picker
            if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onGenerate();
            }
          }}
          data-desk-autofocus=""
        />
        <DeskButton variant="primary" disabled={!ready} loading={busy} onClick={onGenerate}>
          {busy
            ? t('desk_generate_busy', 'Generating…')
            : `✦ ${t('desk_generate_count', 'Generate {{count}}', { count: IMAGES })}`}
        </DeskButton>
      </div>
      {!!problem && (
        <p
          role="alert"
          className="px-[12px] py-[8px] rounded-[8px] bg-desk-warning-soft text-desk-warning text-[13px] font-[600]"
        >
          {problem}
        </p>
      )}
      {(!!images.length || !!pending) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[16px]">
          {images.map((media, i) => {
            const selected = picked.some((p) => p.id === media.id);
            return (
              <button
                key={media.id}
                type="button"
                aria-pressed={selected}
                aria-label={t('desk_generate_image', 'Image {{number}}', { number: i + 1 })}
                onClick={() => onToggle(media)}
                className={clsx(
                  'aspect-video rounded-[12px] overflow-hidden bg-desk-subtle',
                  selected
                    ? 'shadow-[0_0_0_2px_var(--desk-bg),0_0_0_4px_var(--desk-accent)]'
                    : 'hover:shadow-[0_0_0_2px_var(--desk-bg),0_0_0_4px_var(--desk-border)]'
                )}
              >
                <img src={mediaDirectory.set(media.path)} alt="" className="w-full h-full object-cover" />
              </button>
            );
          })}
          {Array.from({ length: pending }).map((_, i) => (
            <div
              key={i}
              aria-hidden="true"
              data-image-pending=""
              className="desk-skeleton aspect-video rounded-[12px] bg-desk-subtle"
            />
          ))}
        </div>
      )}
      <p role="status" className="text-[12px] leading-[16px] font-[500] text-desk-muted">
        {busy
          ? t('desk_generate_progress', '{{ready}} of {{total}} ready. This can take a few minutes, you can close this meanwhile.', {
              ready: images.length,
              total: IMAGES,
            })
          : t('desk_generate_saved', 'Generated images are saved to Media with a ✦ Generated tag.')}
      </p>
    </div>
  );
};
