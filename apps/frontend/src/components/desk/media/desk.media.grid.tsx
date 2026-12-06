'use client';

import { FC, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useDebounce } from 'use-debounce';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useUppyUploader } from '@gitroom/frontend/components/media/new.uploader';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import { DeskChip } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskEmptyState, DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';

// The media library pieces shared by the desk /library page and the media
// picker: the same GET /media list as the classic library, plus its optional
// `kind` and `source` filters.

export interface DeskMediaItem {
  id: string;
  name: string;
  originalName: string | null;
  path: string;
  thumbnail: string | null;
  alt: string | null;
  createdAt: string;
}

export type DeskMediaChoice = 'uploaded' | 'generated' | 'image' | 'video';
// 'all' is the chip that clears every choice
export type DeskMediaFilter = 'all' | DeskMediaChoice;

// Source (uploaded, generated) and type (image, video) chips combine: one
// choice in a group sends that group's parameter, none or both send nothing.
const filterGroups: { param: string; values: DeskMediaChoice[] }[] = [
  { param: 'source', values: ['uploaded', 'generated'] },
  { param: 'kind', values: ['image', 'video'] },
];

const filterParams = (choices: DeskMediaChoice[]) =>
  filterGroups.reduce((params, group) => {
    const picked = group.values.filter((value) => choices.includes(value));
    return picked.length === 1 ? { ...params, [group.param]: picked[0] } : params;
  }, {} as Record<string, string>);

// Only uploads through the Postiz UI keep their original name; files added
// by agents (postiz-drafts) and the AI generator have none.
export const isGeneratedMedia = (media: DeskMediaItem) => !media.originalName;
export const isVideoMedia = (media: DeskMediaItem) => hasExtension(media.path, 'mp4');
export const deskMediaName = (media: DeskMediaItem) => media.originalName || media.name;

// `enabled` false fetches nothing (a closed picker).
export const useDeskMediaList = (
  page: number,
  search: string,
  filter: DeskMediaChoice[],
  enabled = true
) => {
  const fetch = useFetch();
  // a failed request is an error for SWR, never an empty page of results
  const load = useCallback(
    async (key: string) => {
      const res = await fetch(key);
      if (!res.ok) {
        throw new Error(`GET ${key} failed with ${res.status}`);
      }
      return res.json();
    },
    [fetch]
  );
  const params = new URLSearchParams({ page: String(page + 1), ...filterParams(filter) });
  if (search.trim()) {
    params.set('search', search.trim());
  }
  return useSWR<{ pages: number; total: number; results: DeskMediaItem[] }>(
    enabled ? `/media?${params.toString()}` : null,
    load,
    { keepPreviousData: true }
  );
};

// Search, filter and page state for a library view. A new search or filter
// starts again from the first page.
export const useDeskMediaQuery = (enabled = true) => {
  const [search, setSearch] = useState('');
  const [debouncedSearch] = useDebounce(search, 300);
  const [filter, setFilter] = useState<DeskMediaChoice[]>([]);
  const [page, setPage] = useState(0);
  useEffect(() => {
    setPage(0);
  }, [debouncedSearch, filter]);
  const list = useDeskMediaList(page, debouncedSearch, filter, enabled);
  // a chip toggles its choice; 'all' clears them
  const toggleFilter = useCallback((value: DeskMediaFilter) => {
    setFilter((current) =>
      value === 'all'
        ? current.length
          ? []
          : current
        : current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value]
    );
  }, []);
  // both chips of a group mean no filter on it, though both show as selected
  const filtered = !!debouncedSearch.trim() || Object.keys(filterParams(filter)).length > 0;
  return {
    search,
    setSearch,
    debouncedSearch,
    filter,
    toggleFilter,
    filtered,
    page,
    setPage,
    list,
  };
};

// Uploads through the same uploader as the classic library (local disk, R2
// or Transloadit, whichever the instance uses).
export const useDeskMediaUpload = (onUploaded: (media: DeskMediaItem[]) => void) => {
  const t = useT();
  const toaster = useToaster();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const uppy = useUppyUploader({
    allowedFileTypes: 'image/*,video/mp4',
    onUploadSuccess: (result: DeskMediaItem[]) => onUploaded(result.filter(Boolean)),
    onStart: () => setUploading(true),
    onEnd: () => {
      setUploading(false);
      setProgress(0);
    },
  });
  useEffect(() => {
    const onProgress = (value: number) => setProgress(value);
    uppy.on('progress', onProgress);
    return () => {
      uppy.off('progress', onProgress);
    };
  }, [uppy]);

  const addFiles = useCallback(
    (files: File[]) => {
      if (!files.length) {
        return;
      }
      if (uploading) {
        toaster.show(
          t('desk_media_upload_busy', 'An upload is running. Try again when it finishes.'),
          'warning'
        );
        return;
      }
      const total = files.reduce((acc, file) => acc + file.size, 0);
      if (total > 1024 * 1024 * 1024) {
        toaster.show(
          t('upload_size_limit_exceeded', 'Upload size limit exceeded. Maximum 1 GB per upload session.'),
          'warning'
        );
        return;
      }
      for (const file of files) {
        try {
          // same call as the classic library's drop handler
          // @ts-ignore
          uppy.addFile(file);
        } catch {
          // the uploader already showed why the file was refused
        }
      }
    },
    [uppy, uploading, toaster, t]
  );

  const fileInput = (
    <input
      ref={input}
      type="file"
      multiple
      accept="image/*,video/mp4"
      className="hidden"
      onChange={(e) => {
        addFiles(Array.from(e.target.files || []));
        e.target.value = '';
      }}
    />
  );

  return {
    uploading,
    progress,
    addFiles,
    openFileDialog: () => input.current?.click(),
    fileInput,
  };
};

export const DeskMediaToolbar: FC<{
  search: string;
  onSearch: (value: string) => void;
  filter: DeskMediaChoice[];
  onFilter: (value: DeskMediaFilter) => void;
  filters?: DeskMediaFilter[];
}> = ({ search, onSearch, filter, onFilter, filters }) => {
  const t = useT();
  const labels: Record<DeskMediaFilter, string> = {
    all: t('desk_media_all', 'All'),
    uploaded: t('desk_media_uploaded', 'Uploaded'),
    generated: `✦ ${t('desk_media_generated', 'Generated')}`,
    image: t('desk_media_images', 'Images'),
    video: t('desk_media_video', 'Video'),
  };
  return (
    <div className="flex flex-wrap items-center gap-[8px]">
      <DeskInput
        type="search"
        aria-label={t('desk_media_search', 'Search media')}
        placeholder={t('desk_media_search_placeholder', 'Search media…')}
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        leading={<DeskIcon name="research" />}
        className="w-full sm:w-[280px] shrink-0"
        // inside a dialog (the picker), the dialog focuses it on open
        data-desk-autofocus=""
      />
      <div
        role="group"
        aria-label={t('desk_media_filter', 'Filter media')}
        className="flex flex-wrap items-center gap-[8px]"
      >
        {(filters || (Object.keys(labels) as DeskMediaFilter[])).map((value) => (
          <DeskChip
            key={value}
            selected={value === 'all' ? !filter.length : filter.includes(value)}
            onClick={() => onFilter(value)}
          >
            {labels[value]}
          </DeskChip>
        ))}
      </div>
    </div>
  );
};

// m:ss, or h:mm:ss from an hour
const formatDuration = (seconds: number) => {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

// A video's length, read from its metadata only (no download of the file);
// null until it is known or when it can't be read. A tile that already
// renders the <video> passes null and reports the length through the setter.
const useVideoDuration = (src: string | null) => {
  const [duration, setDuration] = useState<number | null>(null);
  useEffect(() => {
    setDuration(null);
    if (!src) {
      return;
    }
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const onLoaded = () => {
      if (Number.isFinite(video.duration)) {
        setDuration(video.duration);
      }
    };
    video.addEventListener('loadedmetadata', onLoaded);
    video.src = src;
    return () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeAttribute('src');
      video.load();
    };
  }, [src]);
  return [duration, setDuration] as const;
};

// One square tile: the picture (or the video's first frame), its badges and
// its name. `marker` is the corner check or selection number.
export const DeskMediaTile: FC<{
  media: DeskMediaItem;
  selected?: boolean;
  marker?: 'check' | number | 'empty';
  onClick: () => void;
}> = ({ media, selected, marker, onClick }) => {
  const t = useT();
  const mediaDirectory = useMediaDirectory();
  const video = isVideoMedia(media);
  const name = deskMediaName(media);
  const [duration, setDuration] = useVideoDuration(
    video && media.thumbnail ? mediaDirectory.set(media.path) : null
  );
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!selected}
      aria-label={name}
      className="group min-w-0 flex flex-col gap-[6px] text-start"
    >
      <span
        className={clsx(
          'relative w-full aspect-square rounded-[10px] overflow-hidden bg-desk-subtle',
          selected
            ? 'shadow-[0_0_0_2px_var(--desk-bg),0_0_0_4px_var(--desk-accent)]'
            : 'group-hover:shadow-[0_0_0_2px_var(--desk-bg),0_0_0_4px_var(--desk-border)]'
        )}
      >
        {video ? (
          media.thumbnail ? (
            <img src={mediaDirectory.set(media.thumbnail)} alt="" className="w-full h-full object-cover" />
          ) : (
            <video
              src={`${mediaDirectory.set(media.path)}#t=0.1`}
              preload="metadata"
              muted
              onLoadedMetadata={(e) => {
                const length = e.currentTarget.duration;
                if (Number.isFinite(length)) {
                  setDuration(length);
                }
              }}
              className="w-full h-full object-cover pointer-events-none"
            />
          )
        ) : (
          <img
            src={mediaDirectory.set(media.path)}
            alt={media.alt || ''}
            loading="lazy"
            className="w-full h-full object-cover"
          />
        )}
        <span className="absolute inset-0 rounded-[10px] shadow-[inset_0_0_0_1px_rgba(24,24,27,0.06)] pointer-events-none" />
        <span className="absolute inset-x-[8px] top-[8px] flex items-start justify-between gap-[4px]">
          {isGeneratedMedia(media) ? (
            <span
              title={t('desk_media_generated_hint', 'Made or added by an agent')}
              className="min-w-0 truncate px-[7px] py-[2px] rounded-full bg-white/90 text-[11px] leading-[14px] font-[700] text-desk-accent">
              ✦ {t('desk_media_generated', 'Generated')}
            </span>
          ) : (
            <span />
          )}
          {marker === 'check' && (
            <span className="w-[20px] h-[20px] rounded-full bg-desk-accent text-desk-on-accent inline-flex items-center justify-center">
              <DeskIcon name="check" size={12} strokeWidth={2.6} />
            </span>
          )}
          {typeof marker === 'number' && (
            <span className="w-[20px] h-[20px] rounded-full bg-desk-accent text-desk-on-accent text-[12px] font-[700] inline-flex items-center justify-center">
              {marker}
            </span>
          )}
          {marker === 'empty' && (
            <span className="w-[20px] h-[20px] rounded-full bg-white/60 shadow-[inset_0_0_0_1.5px_rgba(24,24,27,0.25)]" />
          )}
          {video && marker === undefined && (
            <span className="shrink-0 inline-flex items-center gap-[3px] px-[7px] py-[2px] rounded-full bg-[rgba(24,24,27,0.75)] text-[11px] leading-[14px] font-[700] text-white whitespace-nowrap">
              ▶{' '}
              {duration === null ? (
                t('desk_media_video', 'Video')
              ) : (
                <span className="tabular-nums">
                  <span className="sr-only">{t('desk_media_video', 'Video')}, </span>
                  {formatDuration(duration)}
                </span>
              )}
            </span>
          )}
        </span>
      </span>
      <span className="text-[12px] leading-[16px] font-[600] text-desk-text truncate">{name}</span>
    </button>
  );
};

export const DeskMediaGridSkeleton: FC = () => (
  <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-[16px] gap-y-[20px]">
    {Array.from({ length: 10 }).map((_, i) => (
      <div key={i} className="flex flex-col gap-[6px]">
        <div className="desk-skeleton w-full aspect-square rounded-[10px] bg-desk-subtle" />
        <DeskSkeleton className="w-[70%]" />
      </div>
    ))}
  </div>
);

export const DeskMediaGrid: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-[16px] gap-y-[20px]">
    {children}
  </div>
);

// Nothing in the library, or nothing that matches the search or filter.
export const DeskMediaEmpty: FC<{ filtered: boolean; onUpload?: () => void }> = ({
  filtered,
  onUpload,
}) => {
  const t = useT();
  return filtered ? (
    <DeskEmptyState
      title={t('desk_media_no_match', 'Nothing matches')}
      description={t('desk_media_no_match_hint', 'Try another search or filter.')}
    />
  ) : (
    <DeskEmptyState
      title={t('desk_media_empty', 'No media yet')}
      description={t(
        'desk_media_empty_hint',
        'Upload images or MP4 videos, or drop them here. Images your agents generate show up here too.'
      )}
      action={
        onUpload && (
          <DeskButton variant="primary" size="sm" onClick={onUpload}>
            {t('desk_media_upload', 'Upload')}
          </DeskButton>
        )
      }
    />
  );
};

// GET /media failed: say so and offer a retry, never the empty state.
export const DeskMediaError: FC<{ onRetry: () => void; retrying?: boolean }> = ({
  onRetry,
  retrying,
}) => {
  const t = useT();
  return (
    <div role="alert">
      <DeskEmptyState
        title={t('desk_media_load_failed', 'Couldn’t load your media')}
        description={t(
          'desk_media_load_failed_hint',
          'The media list didn’t load. Your files are safe. Try again in a moment.'
        )}
        action={
          <DeskButton size="sm" loading={retrying} onClick={onRetry}>
            {t('desk_media_retry', 'Try again')}
          </DeskButton>
        }
      />
    </div>
  );
};

export const DeskMediaPager: FC<{
  page: number;
  pages: number;
  onPage: (page: number) => void;
}> = ({ page, pages, onPage }) => {
  const t = useT();
  if (pages <= 1) {
    return null;
  }
  return (
    <nav
      aria-label={t('desk_media_pages', 'Media pages')}
      className="flex items-center justify-center gap-[8px] pt-[24px]"
    >
      <DeskButton size="sm" disabled={page === 0} onClick={() => onPage(page - 1)}>
        {t('desk_media_previous', 'Previous')}
      </DeskButton>
      <span className="text-[13px] font-[600] text-desk-muted tabular-nums">
        {t('desk_media_page_of', '{{page}} of {{pages}}', { page: page + 1, pages })}
      </span>
      <DeskButton size="sm" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>
        {t('desk_media_next', 'Next')}
      </DeskButton>
    </nav>
  );
};
