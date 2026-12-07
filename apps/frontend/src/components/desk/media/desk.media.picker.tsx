'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskTabs } from '@gitroom/frontend/components/desk/ui/tabs';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskProgressBar } from '@gitroom/frontend/components/desk/ui/feedback';
import {
  DeskImageContext,
  DeskMediaGenerate,
  useDeskImages,
  useDeskImagesEnabled,
} from '@gitroom/frontend/components/desk/media/desk.media.generate';
import {
  DeskMediaEmpty,
  DeskMediaGrid,
  DeskMediaGridSkeleton,
  DeskMediaItem,
  DeskMediaPager,
  DeskMediaTile,
  DeskMediaToolbar,
  useDeskMediaQuery,
  useDeskMediaUpload,
} from '@gitroom/frontend/components/desk/media/desk.media.grid';

export type PickerTab = 'generate' | 'library' | 'upload';

// The media picker for Write and Article mode: the same library as the
// desk /library page, plus an upload tab and, with `generate`, a Generate tab
// (hidden while image generation isn't set up). Choosing returns the media in the
// order they were picked; Write turns them into the post's images.
export const DeskMediaPicker: FC<{
  open: boolean;
  onClose: () => void;
  onSelect: (media: DeskMediaItem[]) => void;
  // how many items one post can take, such as 4 images on X
  max?: number;
  // one line under the selection count, such as "up to 4 images or 1 video on X"
  limitHint?: string;
  // the add button and the upload hint, when it isn't for a post
  addLabel?: string;
  dropHint?: string;
  // what Generate draws from
  generate?: DeskImageContext;
  // the tab it opens on, the first one by default
  initialTab?: PickerTab;
}> = ({ open, onClose, onSelect, max = 4, limitHint, addLabel, dropHint, generate, initialTab }) => {
  const t = useT();
  const canGenerate = useDeskImagesEnabled() && !!generate;
  const images = useDeskImages(open, generate);
  const [chosenTab, setTab] = useState<PickerTab | null>(null);
  const wantedTab = chosenTab || initialTab || 'generate';
  const tab = wantedTab === 'generate' && !canGenerate ? 'library' : wantedTab;
  const [picked, setPicked] = useState<DeskMediaItem[]>([]);
  const { search, setSearch, filter, toggleFilter, filtered, page, setPage, list } =
    useDeskMediaQuery(open);
  const { data, isLoading, mutate } = list;

  useEffect(() => {
    if (open) {
      // it stays on this tab when Generate turns out to be on a moment later
      setTab((current) => current || tab);
    } else {
      // on close, so the dialog finds the right tab to focus when it opens
      setPicked([]);
      setTab(null);
    }
  }, [open]);

  const toggle = useCallback(
    (media: DeskMediaItem) =>
      setPicked((current) =>
        current.some((p) => p.id === media.id)
          ? current.filter((p) => p.id !== media.id)
          : current.length >= max
          ? current
          : [...current, media]
      ),
    [max]
  );

  // the uploader keeps the first render's callback, so it reads this
  const openRef = useRef(open);
  openRef.current = open;
  const upload = useDeskMediaUpload((added) => {
    mutate();
    // closed meanwhile: the file is in the library, not picked for the next post
    if (!openRef.current) {
      return;
    }
    setPicked((current) => [...current, ...added].slice(0, max));
    setTab('library');
  });
  const { getRootProps, isDragActive } = useDropzone({
    onDrop: upload.addFiles,
    noClick: true,
    noKeyboard: true,
  });

  const confirm = useCallback(() => {
    if (!picked.length) {
      return;
    }
    onSelect(picked);
    onClose();
  }, [picked, onSelect, onClose]);

  // new images take the place of the last ones, picked or not
  const startImages = () => {
    if (images.ready) {
      setPicked((current) => current.filter((p) => !images.images.some((m) => m.id === p.id)));
      images.start();
    }
  };

  const results = data?.results || [];

  return (
    <DeskDialog
      open={open}
      onClose={onClose}
      width={880}
      escClose
      title={t('desk_media_picker_title', 'Add image')}
      footer={
        <div className="flex-1 flex flex-wrap items-center gap-[8px]">
          <span className="text-[13px] font-[500] text-desk-muted">
            <span className="font-[700] text-desk-text">
              {t('desk_media_picker_selected', '{{count}} selected', { count: picked.length })}
            </span>
            {!!limitHint && ` · ${limitHint}`}
          </span>
          <div className="ms-auto flex items-center gap-[8px]">
            {tab === 'generate' && !!images.images.length ? (
              <DeskButton disabled={!images.ready} onClick={startImages}>
                {t('desk_generate_again', 'Regenerate')}
              </DeskButton>
            ) : (
              <DeskButton onClick={onClose}>{t('desk_cancel', 'Cancel')}</DeskButton>
            )}
            <DeskButton variant="primary" disabled={!picked.length} onClick={confirm}>
              {addLabel
                ? addLabel
                : picked.length
                ? t('desk_media_picker_add_count', 'Add {{count}} to post', { count: picked.length })
                : t('desk_media_picker_add', 'Add to post')}
            </DeskButton>
          </div>
        </div>
      }
    >
      <div
        className="flex flex-col gap-[16px]"
        onKeyDown={(e) => {
          // ⌘↵ adds the selection from anywhere in the picker. Stopped
          // here: the picker has closed by the time the page's shortcuts
          // (on the same document node as React's root) see the key, and
          // Write's ⌘↵ would queue the post too.
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            e.nativeEvent.stopImmediatePropagation();
            confirm();
          }
        }}
      >
        <DeskTabs<PickerTab>
          label={t('desk_media_picker_source', 'Where the image comes from')}
          value={tab}
          onChange={setTab}
          items={[
            ...(canGenerate
              ? [{ value: 'generate' as const, label: `✦ ${t('desk_media_picker_generate', 'Generate')}` }]
              : []),
            { value: 'library', label: t('desk_media_picker_library', 'Library') },
            { value: 'upload', label: t('desk_media_picker_upload', 'Upload') },
          ]}
        />
        {tab === 'generate' && generate ? (
          <DeskMediaGenerate
            context={generate}
            generate={images}
            picked={picked}
            onToggle={toggle}
            onGenerate={startImages}
          />
        ) : tab === 'library' ? (
          <>
            <DeskMediaToolbar
              search={search}
              onSearch={setSearch}
              filter={filter}
              onFilter={toggleFilter}
              filters={['all', 'uploaded', 'generated', 'video']}
            />
            <div className="h-[min(440px,50vh)] overflow-y-auto -mx-[24px] px-[24px] pt-[16px] pb-[8px] border-y border-desk-border">
              {isLoading && !data ? (
                <DeskMediaGridSkeleton />
              ) : !results.length ? (
                <DeskMediaEmpty
                  filtered={filtered}
                  onUpload={() => setTab('upload')}
                />
              ) : (
                <>
                  <DeskMediaGrid>
                    {results.map((media) => {
                      const at = picked.findIndex((p) => p.id === media.id);
                      return (
                        <DeskMediaTile
                          key={media.id}
                          media={media}
                          selected={at > -1}
                          marker={at > -1 ? at + 1 : 'empty'}
                          onClick={() => toggle(media)}
                        />
                      );
                    })}
                  </DeskMediaGrid>
                  <DeskMediaPager page={page} pages={data?.pages || 0} onPage={setPage} />
                </>
              )}
            </div>
          </>
        ) : (
          <div
            {...getRootProps()}
            className={clsx(
              'h-[min(440px,50vh)] flex flex-col items-center justify-center gap-[12px] rounded-[12px] border border-dashed text-center px-[24px] outline-none',
              isDragActive ? 'border-desk-accent bg-desk-accent-soft' : 'border-desk-border'
            )}
          >
            {upload.fileInput}
            <div className="text-[15px] font-[700] text-desk-text">
              {t('desk_media_picker_drop', 'Drop images or an MP4 here')}
            </div>
            <div className="text-[13px] font-[500] text-desk-muted">
              {dropHint ||
                t('desk_media_picker_drop_hint', 'They go into your media library and are picked for this post.')}
            </div>
            {upload.uploading ? (
              <div className="w-[240px]">
                <DeskProgressBar
                  value={upload.progress}
                  label={t('desk_media_uploading', 'Uploading')}
                  showValue
                />
              </div>
            ) : (
              <DeskButton variant="primary" onClick={upload.openFileDialog}>
                {t('desk_media_picker_choose', 'Choose files')}
              </DeskButton>
            )}
          </div>
        )}
      </div>
    </DeskDialog>
  );
};
