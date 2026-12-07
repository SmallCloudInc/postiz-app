'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDropzone } from 'react-dropzone';
import clsx from 'clsx';
import { KeyedMutator } from 'swr';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskAutosizeTextarea } from '@gitroom/frontend/components/desk/ui/autosize.textarea';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskMenuItem, DeskPopover } from '@gitroom/frontend/components/desk/ui/popover';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import {
  DeskMediaItem,
  isVideoMedia,
  useDeskMediaUpload,
} from '@gitroom/frontend/components/desk/media/desk.media.grid';
import { useDeskImagesEnabled } from '@gitroom/frontend/components/desk/media/desk.media.generate';
import { DeskMediaPicker, PickerTab } from '@gitroom/frontend/components/desk/media/desk.media.picker';
import { WriteMedia } from '@gitroom/frontend/components/desk/write/desk.write.data';
import { DeskIdeaTemplates, useIdeaTemplates } from '@gitroom/frontend/components/desk/ideas/desk.idea.templates';
import { DeskIdeaNotes } from '@gitroom/frontend/components/desk/ideas/desk.idea.notes';
import {
  IdeaDetail,
  IdeaOutput,
  IdeaTemplate,
  isWaiting,
  latestVariations,
  useIdea,
  useIdeaChange,
  useIdeaColumns,
  useIdeaImageSources,
} from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';

// a moment after he stops typing
const SAVE_MS = 800;
// the images one post can take on X
const MAX_IMAGES = 4;

// /ideas/<id> (SMA-107, SMA-111): the idea, its labels and images, and its
// notes (Paper "Ideas / Idea detail").
export const DeskIdea: FC<{ id: string }> = ({ id }) => {
  const t = useT();
  const { data, error, mutate } = useIdea(id);
  if (data) {
    return <IdeaPage idea={data} mutate={mutate} />;
  }
  return (
    <DeskPage crumb title={<BackToIdeas />}>
      {error ? (
        <p role="alert" className="px-[12px] py-[8px] rounded-[8px] bg-desk-danger-soft text-desk-danger text-[13px] font-[600]">
          {t('desk_idea_error', 'Couldn’t load this idea: {{message}}', { message: error.message })}
        </p>
      ) : (
        <DeskSkeleton lines={6} />
      )}
    </DeskPage>
  );
};

const BackToIdeas: FC = () => {
  const t = useT();
  return (
    <Link href="/ideas" className="inline-flex items-center gap-[6px] text-desk-muted hover:text-desk-text">
      <DeskIcon name="left" />
      {t('desk_nav_ideas', 'Ideas')}
    </Link>
  );
};

const IdeaPage: FC<{ idea: IdeaDetail; mutate: KeyedMutator<IdeaDetail> }> = ({ idea, mutate }) => {
  const t = useT();
  const router = useRouter();
  const toast = useDeskToast();
  const change = useIdeaChange();
  const columns = useIdeaColumns();
  const [title, setTitle] = useState(idea.title);
  const [body, setBody] = useState(idea.body);
  const reload = useCallback(() => mutate(), [mutate]);
  const [saved, setSaved] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [picking, setPicking] = useState<IdeaTemplate | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Changes are saved one at a time, in order. The cached idea gets each one
  // at once: the page starts from it when he comes back, and labels and
  // images are built from it.
  const cache = useCallback(
    (patch: Partial<IdeaDetail>) =>
      mutate((current) => current && { ...current, ...patch }, { revalidate: false }),
    [mutate]
  );
  const queue = useRef<Promise<void>>(Promise.resolve());

  // typing is saved a moment after he stops, when he leaves the field and
  // when he leaves the page
  const pending = useRef<{ title?: string; body?: string }>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const save = useCallback(() => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const patch = pending.current;
      if (!Object.keys(patch).length) {
        return;
      }
      pending.current = {};
      const done = await change('PATCH', `/${idea.id}`, patch);
      // under anything typed since; kept for the next save when it failed
      const newest = { ...patch, ...pending.current };
      if (!done) {
        pending.current = newest;
      }
      cache(newest);
      setSaved(!done ? 'failed' : Object.keys(pending.current).length ? 'saving' : 'saved');
    });
    return queue.current;
  }, [change, cache, idea.id]);
  useEffect(
    () => () => {
      save();
    },
    [save]
  );
  // leaving with unsaved text asks first
  useEffect(() => {
    if (saved === 'saved') {
      return;
    }
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saved]);
  // an edit made in another tab, when nothing here is waiting to be saved
  useEffect(() => {
    if (saved === 'saved' && !Object.keys(pending.current).length) {
      setTitle(idea.title);
      setBody(idea.body);
    }
  }, [idea.title, idea.body]);

  const type = (patch: { title?: string; body?: string }) => {
    const next = { ...pending.current, ...patch };
    // an idea keeps its title until he types a new one
    if (next.title !== undefined && !next.title.trim()) {
      delete next.title;
    }
    pending.current = next;
    clearTimeout(timer.current);
    if (Object.keys(next).length) {
      cache(next);
      setSaved('saving');
      timer.current = setTimeout(save, SAVE_MS);
    } else {
      setSaved('saved');
    }
  };

  const lists = useRef(0);
  const update = useCallback(
    (patch: { labels?: string[]; media?: WriteMedia[] }) => {
      cache(patch);
      lists.current += 1;
      queue.current = queue.current.then(async () => {
        await change('PATCH', `/${idea.id}`, patch);
        lists.current -= 1;
        // once the last one is in
        if (!lists.current) {
          await mutate();
        }
      });
    },
    [cache, change, idea.id, mutate]
  );

  const remove = async () => {
    await save();
    if (await change('DELETE', `/${idea.id}`)) {
      router.push('/ideas');
      toast.success(t('desk_ideas_deleted', 'Idea deleted'), {
        label: t('desk_queue_undo', 'Undo'),
        run: async () => {
          if (await change('POST', `/${idea.id}/restore`)) {
            router.push(`/ideas/${idea.id}`);
          }
        },
      });
    }
  };

  const column = columns.find((c) => c.status === idea.status)?.label || '';

  return (
    <DeskPage
      crumb
      width={1600}
      title={<BackToIdeas />}
      actions={
        <>
          <span role="status" className="hidden sm:inline px-[8px] text-[13px] font-[600] text-desk-muted">
            {saved === 'saved'
              ? t('desk_write_saved', 'Saved')
              : saved === 'saving'
              ? t('desk_write_saving', 'Saving…')
              : t('desk_idea_not_saved', 'Not saved')}
          </span>
          <DeskPopover
            role="menu"
            align="end"
            trigger={(props) => (
              <DeskButton {...props} aria-label={t('desk_idea_column', 'Column: {{column}}', { column })}>
                {column}
                <DeskIcon name="chevron" size={14} />
              </DeskButton>
            )}
          >
            {columns.map(({ status, label }) => (
              <DeskMenuItem
                key={status}
                trailing={status === idea.status ? <DeskIcon name="check" size={14} /> : null}
                onSelect={async () => {
                  if (status !== idea.status) {
                    await change('PUT', `/${idea.id}/move`, { status });
                    mutate();
                  }
                }}
              >
                {label}
              </DeskMenuItem>
            ))}
          </DeskPopover>
          {!isWaiting(idea.variationsRequest) && (
            <DeskButton
              className="hidden sm:inline-flex"
              variant={idea.notes.length ? 'primary' : 'secondary'}
              onClick={() => setPicking('build_log')}
            >
              {t('desk_template_title', 'Choose a template')}
            </DeskButton>
          )}
          <DeskPopover
            role="menu"
            align="end"
            trigger={(props) => <DeskIconButton icon="more" label={t('desk_more', 'More')} {...props} />}
          >
            <DeskMenuItem danger onSelect={remove}>
              {t('desk_ideas_delete', 'Delete idea')}
            </DeskMenuItem>
          </DeskPopover>
        </>
      }
    >
      <div className="flex flex-col lg:flex-row gap-[32px] lg:gap-0 lg:min-h-[calc(100dvh-164px)]">
        <div className="flex-1 min-w-0 flex flex-col gap-[24px] lg:pe-[40px] xl:px-[24px] xl:pe-[56px]">
          <div className="flex flex-col gap-[8px]">
            <h1 className="sr-only">{idea.title}</h1>
            <DeskAutosizeTextarea
              tone="editor"
              minRows={1}
              maxLength={300}
              value={title}
              aria-label={t('desk_idea_title', 'Title')}
              placeholder={t('desk_idea_title', 'Title')}
              className="!text-[28px] !leading-[34px] !font-[700] tracking-[-0.02em]"
              onChange={(e) => {
                const next = e.target.value.replace(/\n/g, ' ');
                setTitle(next);
                type({ title: next });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  bodyRef.current?.focus();
                }
              }}
              onBlur={save}
            />
            <DeskAutosizeTextarea
              ref={bodyRef}
              tone="editor"
              minRows={3}
              maxLength={20000}
              value={body}
              aria-label={t('desk_idea_body', 'Details')}
              placeholder={t('desk_idea_body_placeholder', 'Add some detail')}
              className="!text-[16px] !leading-[26px]"
              onChange={(e) => {
                setBody(e.target.value);
                type({ body: e.target.value });
              }}
              onBlur={save}
            />
          </div>
          <IdeaLabels labels={idea.labels} onChange={(labels) => update({ labels })} />
          <IdeaImages idea={idea} media={idea.media} onChange={(media) => update({ media })} />
          <IdeaVariationsSummary idea={idea} onChoose={() => setPicking('build_log')} />
        </div>
        <DeskIdeaNotes idea={idea} reload={reload} beforeAsk={save} />
      </div>
      <DeskIdeaTemplates
        idea={idea}
        open={picking}
        onClose={() => setPicking(null)}
        beforeAsk={save}
        onAsked={(output) => {
          mutate();
          router.push(`/ideas/${idea.id}/variations?view=${output}`);
        }}
      />
    </DeskPage>
  );
};

// the newest variations of each kind, each linking to its view
const IdeaVariationsSummary: FC<{ idea: IdeaDetail; onChoose: () => void }> = ({ idea, onChoose }) => {
  const t = useT();
  const templates = useIdeaTemplates();
  const waiting = isWaiting(idea.variationsRequest);
  const rows = (['single', 'series', 'thread'] as IdeaOutput[]).flatMap((output) => {
    const variations = latestVariations(idea, output);
    return variations.length ? [{ output, variations }] : [];
  });
  return (
    <section
      aria-label={t('desk_idea_variations', 'Variations')}
      className="pt-[24px] flex flex-col gap-[10px] border-t border-desk-border"
    >
      <h2 className="text-[16px] font-[700] text-desk-text">{t('desk_idea_variations', 'Variations')}</h2>
      {waiting && (
        <Link
          href={`/ideas/${idea.id}/variations`}
          className="text-[14px] leading-[21px] font-[600] text-desk-accent hover:underline"
        >
          {t('desk_idea_writing', 'Grok Bot is writing: {{template}}', {
            template: templates.find((template) => template.id === idea.variationsRequest?.template)?.name || '',
          })}
        </Link>
      )}
      {rows.map(({ output, variations }) => (
        <Link
          key={output}
          href={`/ideas/${idea.id}/variations?view=${output}`}
          className="px-[14px] py-[12px] flex items-center gap-[8px] rounded-[10px] shadow-[inset_0_0_0_1px_var(--desk-border)] text-[14px] font-[600] text-desk-text hover:bg-desk-surface"
        >
          {templates.find((template) => template.id === variations[0].template)?.name}
          <span className="text-[13px] text-desk-muted">{variations.length}</span>
          <DeskIcon name="right" className="ms-auto text-desk-muted" />
        </Link>
      ))}
      {!waiting && !rows.length && (
        <p className="text-[14px] leading-[21px] font-[500] text-desk-muted">
          {idea.notes.length
            ? t('desk_idea_variations_empty', 'Nothing here yet. Choose a template to get four starting points.')
            : t('desk_idea_variations_notes', 'Nothing here yet. They work best once the idea has notes.')}
        </p>
      )}
      {!waiting && (
        <DeskButton className="sm:hidden self-start" onClick={onChoose}>
          {t('desk_template_title', 'Choose a template')}
        </DeskButton>
      )}
    </section>
  );
};

const IdeaLabels: FC<{ labels: string[]; onChange: (labels: string[]) => void }> = ({ labels, onChange }) => {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  // Enter or Esc gives the focus back to the button
  const button = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  useEffect(() => {
    if (!adding && back.current) {
      back.current = false;
      button.current?.focus();
    }
  }, [adding]);
  const add = () => {
    const label = text.trim();
    if (label && !labels.includes(label)) {
      onChange([...labels, label]);
    }
    setText('');
    setAdding(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-[8px]">
      {labels.map((label) => (
        <span
          key={label}
          className="h-[28px] ps-[10px] pe-[4px] inline-flex items-center gap-[2px] rounded-full bg-desk-subtle text-[13px] font-[600] text-desk-text"
        >
          {label}
          <button
            type="button"
            aria-label={t('desk_idea_remove_label', 'Remove label {{label}}', { label })}
            onClick={() => onChange(labels.filter((l) => l !== label))}
            className="w-[20px] h-[20px] inline-flex items-center justify-center rounded-full text-desk-muted hover:text-desk-text"
          >
            <DeskIcon name="close" size={12} />
          </button>
        </span>
      ))}
      {adding ? (
        <input
          autoFocus
          value={text}
          maxLength={40}
          data-desk-ring="off"
          aria-label={t('desk_idea_add_label', 'Add label')}
          onChange={(e) => setText(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              back.current = true;
              add();
            } else if (e.key === 'Escape') {
              back.current = true;
              setText('');
              setAdding(false);
            }
          }}
          className="h-[28px] w-[140px] px-[10px] rounded-full bg-desk-bg text-[13px] font-[600] text-desk-text shadow-[inset_0_0_0_1px_var(--desk-accent)]"
        />
      ) : (
        labels.length < 10 && (
          <button
            ref={button}
            type="button"
            onClick={() => setAdding(true)}
            className="h-[28px] inline-flex items-center gap-[4px] text-[13px] font-[600] text-desk-muted hover:text-desk-text"
          >
            <DeskIcon name="plus" size={14} />
            {t('desk_idea_add_label', 'Add label')}
          </button>
        )
      )}
    </div>
  );
};

// The idea's images, through the same picker and upload as Write
const IdeaImages: FC<{
  idea: IdeaDetail;
  media: WriteMedia[];
  onChange: (media: WriteMedia[]) => void;
}> = ({ idea, media, onChange }) => {
  const t = useT();
  const toast = useDeskToast();
  const mediaDirectory = useMediaDirectory();
  const canGenerate = useDeskImagesEnabled();
  const imageSources = useIdeaImageSources();
  // the tab the picker opens on
  const [picking, setPicking] = useState<PickerTab | null>(null);
  const room = MAX_IMAGES - media.length;
  // the uploader keeps the first render's callback, so it reads these
  const latest = useRef({ media, onChange });
  useEffect(() => {
    latest.current = { media, onChange };
  }, [media, onChange]);

  const add = (picked: DeskMediaItem[]) => {
    const { media, onChange } = latest.current;
    const images = picked.filter((m) => !isVideoMedia(m));
    if (images.length < picked.length) {
      toast.warning(t('desk_idea_images_only', 'Ideas take images, add a video in Write'));
    }
    if (images.length) {
      onChange(
        [
          ...media,
          ...images
            .filter((m) => !media.some((x) => x.id === m.id))
            .map((m) => ({ id: m.id, path: m.path, alt: m.alt || undefined })),
        ].slice(0, MAX_IMAGES)
      );
    }
  };
  const upload = useDeskMediaUpload(add);
  const { getRootProps, isDragActive } = useDropzone({
    onDrop: upload.addFiles,
    noClick: true,
    noKeyboard: true,
    disabled: !room,
  });

  return (
    <div {...getRootProps()} role="group" aria-label={t('desk_idea_images', 'Images')} className="outline-none">
      {upload.fileInput}
      {media.length ? (
        <div className="flex flex-wrap gap-[12px]">
          {media.map((item) => (
            <div key={item.id} className="group relative h-[130px] max-w-full rounded-[10px] overflow-hidden shadow-[0_0_0_1px_var(--desk-border)]">
              <img src={mediaDirectory.set(item.path)} alt={item.alt || ''} className="h-full w-auto max-w-[260px] object-cover" />
              <DeskIconButton
                icon="close"
                size="sm"
                label={t('desk_idea_remove_image', 'Remove image')}
                onClick={() => onChange(media.filter((m) => m.id !== item.id))}
                className="absolute top-[6px] end-[6px] bg-desk-bg opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
              />
            </div>
          ))}
          {!!room && (
            <button
              type="button"
              disabled={upload.uploading}
              onClick={() => setPicking('generate')}
              className={clsx(
                'w-[130px] h-[130px] flex flex-col items-center justify-center gap-[6px] rounded-[10px] border border-dashed text-[13px] font-[600] text-desk-muted hover:text-desk-text',
                isDragActive ? 'border-desk-accent bg-desk-accent-soft' : 'border-[#c9c9cf]'
              )}
            >
              <DeskIcon name="media" size={18} />
              {upload.uploading ? t('desk_media_uploading', 'Uploading') : t('desk_media_picker_title', 'Add image')}
            </button>
          )}
        </div>
      ) : (
        <div
          className={clsx(
            'min-h-[72px] px-[20px] py-[12px] flex flex-wrap items-center gap-x-[16px] gap-y-[8px] rounded-[10px] border border-dashed',
            isDragActive ? 'border-desk-accent bg-desk-accent-soft' : 'border-[#c9c9cf]'
          )}
        >
          <DeskIcon name="media" size={18} className="text-desk-muted" />
          <span className="flex-1 text-[14px] font-[500] text-desk-muted whitespace-nowrap">
            {upload.uploading ? t('desk_media_uploading', 'Uploading') : t('desk_idea_drop_images', 'Drop images here')}
          </span>
          <span className="flex gap-[8px]">
            {canGenerate && (
              <DeskButton onClick={() => setPicking('generate')}>
                ✦ {t('desk_media_picker_generate', 'Generate')}
              </DeskButton>
            )}
            <DeskButton onClick={() => setPicking('library')}>{t('desk_media_picker_library', 'Library')}</DeskButton>
            <DeskButton disabled={upload.uploading} onClick={upload.openFileDialog}>
              {t('desk_media_picker_upload', 'Upload')}
            </DeskButton>
          </span>
        </div>
      )}
      <DeskMediaPicker
        addLabel={t('desk_media_picker_add_idea', 'Add to idea')}
        dropHint={t('desk_media_picker_drop_hint_idea', 'They go into your media library and are picked for this idea.')}
        open={!!picking}
        initialTab={picking || undefined}
        generate={{
          scope: idea.id,
          title: idea.notes.some((note) => note.included)
            ? t('desk_generate_from_idea_notes', 'Based on this idea and its notes')
            : t('desk_generate_from_idea', 'Based on this idea'),
          sources: imageSources(idea),
        }}
        onClose={() => setPicking(null)}
        max={Math.max(1, room)}
        limitHint={t('desk_idea_image_limit', 'up to 4 images')}
        onSelect={add}
      />
    </div>
  );
};
