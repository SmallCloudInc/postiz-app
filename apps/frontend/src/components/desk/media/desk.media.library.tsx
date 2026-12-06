'use client';

import { FC, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useDropzone } from 'react-dropzone';
import dayjs from 'dayjs';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskTooltip } from '@gitroom/frontend/components/desk/ui/tooltip';
import { DeskKbd, keyLabel } from '@gitroom/frontend/components/desk/ui/kbd';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import { DeskProgressBar } from '@gitroom/frontend/components/desk/ui/feedback';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { useDeskShortcut } from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';
import { useDeskShell } from '@gitroom/frontend/components/desk/desk.shell.context';
import {
  DeskMediaEmpty,
  DeskMediaError,
  DeskMediaGrid,
  DeskMediaGridSkeleton,
  DeskMediaItem,
  DeskMediaPager,
  DeskMediaTile,
  DeskMediaToolbar,
  deskMediaName,
  isGeneratedMedia,
  isVideoMedia,
  useDeskMediaQuery,
  useDeskMediaUpload,
} from '@gitroom/frontend/components/desk/media/desk.media.grid';

// The side panel shows from the `lg` breakpoint, like DeskPage's <aside>.
const useWideScreen = () => {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setWide(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return wide;
};

const fieldLabel = 'text-[12px] font-[700] tracking-[0.04em] uppercase text-desk-muted';

// The side panel: a bigger preview, what the file is, its alt text, and
// download and delete.
const DeskMediaDetails: FC<{
  media: DeskMediaItem;
  onClose: () => void;
  onDelete: () => void;
  onSaved: (media: DeskMediaItem) => void;
}> = ({ media, onClose, onDelete, onSaved }) => {
  const t = useT();
  const router = useRouter();
  const fetch = useFetch();
  const toast = useDeskToast();
  const mediaDirectory = useMediaDirectory();
  const [alt, setAlt] = useState(media.alt || '');
  useEffect(() => {
    setAlt(media.alt || '');
  }, [media.id, media.alt]);

  const saveAlt = useCallback(async () => {
    if (alt === (media.alt || '')) {
      return;
    }
    const res = await fetch('/media/information', {
      method: 'POST',
      body: JSON.stringify({ id: media.id, alt }),
    });
    if (!res.ok) {
      toast.warning(t('desk_media_alt_failed', 'Couldn’t save the alt text. Try again.'));
      return;
    }
    onSaved({ ...media, alt });
    toast.success(t('desk_media_alt_saved', 'Alt text saved'));
  }, [alt, media, fetch, onSaved, toast, t]);

  const name = deskMediaName(media);
  const extension = (media.path.split('.').pop() || '').toUpperCase();
  const video = isVideoMedia(media);

  return (
    <div className="flex-1 flex flex-col gap-[16px] min-h-0">
      <div className="flex items-center gap-[8px]">
        <h2 className="flex-1 min-w-0 text-[14px] font-[700] text-desk-text truncate">{name}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('desk_close', 'Close')}
          className="rounded-[5px] hover:opacity-80"
        >
          <DeskKbd keys={['escape']} />
        </button>
      </div>
      <div className="w-full aspect-[4/3] rounded-[12px] overflow-hidden bg-desk-subtle shadow-[inset_0_0_0_1px_rgba(24,24,27,0.06)]">
        {video ? (
          <video
            key={media.id}
            src={mediaDirectory.set(media.path)}
            controls
            preload="metadata"
            className="w-full h-full object-contain bg-black"
          />
        ) : (
          <img
            src={mediaDirectory.set(media.path)}
            alt={media.alt || ''}
            className="w-full h-full object-contain"
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-[6px]">
        {isGeneratedMedia(media) ? (
          <DeskTooltip content={t('desk_media_generated_hint', 'Made or added by an agent')}>
            <span tabIndex={0} className="inline-flex rounded-full">
              <DeskBadge tone="accent">✦ {t('desk_media_generated', 'Generated')}</DeskBadge>
            </span>
          </DeskTooltip>
        ) : (
          <DeskBadge>{t('desk_media_uploaded', 'Uploaded')}</DeskBadge>
        )}
        <DeskBadge>
          {extension} · {dayjs(media.createdAt).format('MMM D, YYYY')}
        </DeskBadge>
      </div>
      {!video && (
        <DeskInput
          id="desk-media-alt"
          label={<span className={fieldLabel}>{t('desk_media_alt', 'Alt text')}</span>}
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          onBlur={saveAlt}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            }
          }}
          placeholder={t('desk_media_alt_placeholder', 'Describe the image for screen readers')}
        />
      )}
      <div className="mt-auto flex items-center gap-[8px] pt-[16px]">
        <DeskButton
          variant="primary"
          // Write reads the media id once its picker lands (SMA-82)
          onClick={() => router.push(`/write?media=${encodeURIComponent(media.id)}`)}
        >
          {t('desk_media_use_in_post', 'Use in new post')}
        </DeskButton>
        <a
          href={mediaDirectory.set(media.path)}
          download={name}
          target="_blank"
          rel="noreferrer"
          className="h-[34px] px-[12px] inline-flex items-center rounded-[8px] text-[13px] font-[600] text-desk-text bg-desk-bg shadow-[inset_0_0_0_1px_var(--desk-border)] hover:bg-desk-surface"
        >
          {t('desk_media_download', 'Download')}
        </a>
        <DeskButton
          variant="ghost"
          className="ms-auto !text-desk-danger font-[700]"
          onClick={onDelete}
        >
          {t('desk_media_delete', 'Delete')}
        </DeskButton>
      </div>
    </div>
  );
};

// The desk media library (/library): the same media as the classic /media
// page, in the desk design.
export const DeskMediaLibrary: FC = () => {
  const t = useT();
  const fetch = useFetch();
  const toast = useDeskToast();
  const { search, setSearch, filter, toggleFilter, filtered, page, setPage, list } =
    useDeskMediaQuery();
  const { data, error, isLoading, isValidating, mutate } = list;
  const [selected, setSelected] = useState<DeskMediaItem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { panelOpen, focusMode, openPalette } = useDeskShell();
  const wide = useWideScreen();
  // on a phone, in focus mode or with the panel hidden, the details open in
  // a dialog instead of the side panel
  const inPanel = wide && panelOpen && !focusMode;

  const upload = useDeskMediaUpload(async (added) => {
    // open the new file as the list returns it (with its date); a video
    // still being normalized isn't listed yet, so nothing opens for it
    const fresh = await mutate();
    const first = fresh?.results.find((m) => m.id === added[0]?.id);
    if (first) {
      setSelected(first);
    }
    toast.success(
      added.length === 1
        ? t('desk_media_uploaded_one', '{{name}} uploaded', { name: deskMediaName(added[0]) })
        : t('desk_media_uploaded_count', '{{count}} files uploaded', { count: added.length })
    );
  });

  const { getRootProps, isDragActive } = useDropzone({
    onDrop: upload.addFiles,
    noClick: true,
    noKeyboard: true,
  });

  useDeskShortcut('mod+u', upload.openFileDialog, {
    description: t('desk_shortcut_upload', 'Upload media'),
    allowInInputs: true,
  });
  const closeDetails = useCallback(() => setSelected(null), []);
  useDeskShortcut('escape', closeDetails, {
    description: t('desk_shortcut_close_preview', 'Close the preview'),
    enabled: !!selected && !confirming && inPanel,
  });

  const remove = useCallback(async () => {
    if (!selected) {
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch(`/media/${selected.id}`, { method: 'DELETE' });
      if (!res.ok) {
        toast.warning(t('desk_media_delete_failed', 'Couldn’t delete the file. Try again.'));
        return;
      }
      const name = deskMediaName(selected);
      setSelected(null);
      setConfirming(false);
      const result = await mutate();
      // deleting the last file of the last page leaves nothing to show there
      if (result && page >= Math.max(1, result.pages)) {
        setPage(Math.max(0, result.pages - 1));
      }
      toast.success(t('desk_media_deleted', '{{name}} deleted', { name }));
    } finally {
      setDeleting(false);
    }
  }, [selected, fetch, mutate, page, setPage, toast, t]);

  const details = selected ? (
    <DeskMediaDetails
      media={selected}
      onClose={closeDetails}
      onDelete={() => setConfirming(true)}
      onSaved={(media) => {
        setSelected(media);
        mutate();
      }}
    />
  ) : null;
  const results = data?.results || [];
  const uploadKeys = `${keyLabel('mod')} U`;

  return (
    <DeskPage
      title={t('desk_nav_media', 'Media')}
      crumb
      width={780}
      panelLabel={t('desk_media_details', 'Media details')}
      actions={
        <>
          <DeskButton
            variant="primary"
            size="md"
            onClick={upload.openFileDialog}
            loading={upload.uploading}
            className="font-[700]"
          >
            {t('desk_media_upload', 'Upload')}
            <span className="hidden md:inline opacity-80 font-[600]">{uploadKeys}</span>
          </DeskButton>
          <button
            type="button"
            onClick={openPalette}
            aria-keyshortcuts="Meta+K Control+K"
            className="hidden md:inline-flex h-[34px] items-center gap-[8px] ps-[10px] pe-[6px] rounded-[8px] text-[13px] font-[600] text-desk-muted bg-desk-bg shadow-[inset_0_0_0_1px_var(--desk-border)] hover:text-desk-text"
          >
            {t('desk_search_or_jump', 'Search or jump to…')}
            <DeskKbd keys={['mod', 'k']} />
          </button>
        </>
      }
      panel={inPanel && details ? details : undefined}
    >
      <div {...getRootProps()} className="relative flex flex-col gap-[20px] outline-none">
        {upload.fileInput}
        {isDragActive && (
          <div className="absolute -inset-[12px] z-[5] rounded-[14px] border-2 border-dashed border-desk-accent bg-desk-accent-soft/90 flex items-center justify-center text-[15px] font-[700] text-desk-accent">
            {t('desk_media_drop', 'Drop to upload')}
          </div>
        )}
        <div className="flex flex-col gap-[4px]">
          <h1 className="text-[28px] leading-[34px] font-[700] tracking-[-0.02em] text-desk-text">
            {t('desk_nav_media', 'Media')}
          </h1>
          <p className="text-[14px] leading-[18px] font-[500] text-desk-muted">
            {!data || error
              ? t('desk_media_summary_loading', 'Drop files anywhere to upload')
              : (data.total ?? results.length) === 1
              ? t('desk_media_summary_one', '1 file · drop files anywhere to upload')
              : t('desk_media_summary', '{{count}} files · drop files anywhere to upload', {
                  count: data.total ?? results.length,
                })}
          </p>
        </div>
        {upload.uploading && (
          <DeskProgressBar
            value={upload.progress}
            label={t('desk_media_uploading', 'Uploading')}
            showValue
          />
        )}
        <DeskMediaToolbar
          search={search}
          onSearch={setSearch}
          filter={filter}
          onFilter={toggleFilter}
        />
        {error ? (
          <DeskMediaError onRetry={() => mutate()} retrying={isValidating} />
        ) : isLoading && !data ? (
          <DeskMediaGridSkeleton />
        ) : !results.length ? (
          <DeskMediaEmpty filtered={filtered} onUpload={upload.openFileDialog} />
        ) : (
          <>
            <DeskMediaGrid>
              {results.map((media) => (
                <DeskMediaTile
                  key={media.id}
                  media={media}
                  selected={selected?.id === media.id}
                  marker={selected?.id === media.id ? 'check' : undefined}
                  onClick={() =>
                    setSelected((current) => (current?.id === media.id ? null : media))
                  }
                />
              ))}
            </DeskMediaGrid>
            <DeskMediaPager page={page} pages={data?.pages || 0} onPage={setPage} />
          </>
        )}
      </div>
      <DeskDialog
        open={!inPanel && !!selected && !confirming}
        onClose={closeDetails}
        title={t('desk_media_details', 'Media details')}
        bare
      >
        <div className="flex flex-col p-[20px] min-h-[420px]">{details}</div>
      </DeskDialog>
      <DeskDialog
        open={confirming && !!selected}
        onClose={() => setConfirming(false)}
        role="alertdialog"
        title={t('desk_media_delete_title', 'Delete {{name}}?', {
          name: selected ? deskMediaName(selected) : '',
        })}
        description={t(
          'desk_media_delete_description',
          'It leaves your media library. Posts that already use it keep it. This can’t be undone.'
        )}
        footer={
          <>
            <DeskButton onClick={() => setConfirming(false)}>
              {t('desk_cancel', 'Cancel')}
            </DeskButton>
            <DeskButton variant="danger" loading={deleting} onClick={remove}>
              {t('desk_media_delete_file', 'Delete file')}
            </DeskButton>
          </>
        }
      />
    </DeskPage>
  );
};
