'use client';

import { FC, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { countLength } from '@gitroom/helpers/utils/count.length';
import { findLinks } from '@gitroom/helpers/utils/strip.links';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { DeskAutosizeTextarea } from '@gitroom/frontend/components/desk/ui/autosize.textarea';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskTooltip } from '@gitroom/frontend/components/desk/ui/tooltip';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import { DeskKbd } from '@gitroom/frontend/components/desk/ui/kbd';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { WriteMedia } from '@gitroom/frontend/components/desk/write/desk.write.data';

export interface WritePart {
  // a stable key for React and drag and drop, not saved
  key: string;
  text: string;
  media: WriteMedia[];
}

export interface WriteChannel {
  name: string;
  handle: string;
  picture?: string | null;
  // the channel removes links before posting (STRIP_LINKS_FROM_X_POSTS)
  stripLinks: boolean;
}

// X's limit for a post; a quote post ends with the quoted post's link, a
// space and 23 characters (XProvider.maxLength)
export const X_LIMIT = 280;
export const QUOTE_LINK_LENGTH = 24;
export const MAX_IMAGES = 4;

export const partLimit = (index: number, quoteUrl: string) =>
  X_LIMIT - (index === 0 && quoteUrl.trim() ? QUOTE_LINK_LENGTH : 0);

// a post's link on x.com or twitter.com, as XProvider.quoteSettings reads it
export const quotedPostId = (url: string) =>
  /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:[A-Za-z0-9_]{1,15}|i(?:\/web)?)\/status(?:es)?\/(\d{1,20})(?:[/?#]|$)/i.exec(
    url.trim()
  )?.[1];

export const isVideo = (media: WriteMedia) => /\.mp4$/i.test(media.path);
// X takes up to 4 images or 1 video
export const mediaFull = (part?: WritePart) =>
  !!part && (part.media.length >= MAX_IMAGES || part.media.some(isVideo));

// The 280 ring: fills as the post grows, warns in the last 20 characters,
// and shows how many are left (negative when over).
export const DeskCharacterRing: FC<{ used: number; limit: number }> = ({ used, limit }) => {
  const t = useT();
  const left = limit - used;
  const tone = left < 0 ? 'var(--desk-danger)' : left <= 20 ? 'var(--desk-warning)' : 'var(--desk-accent)';
  const r = 8;
  const circumference = 2 * Math.PI * r;
  const filled = Math.min(1, Math.max(0, used / limit));
  return (
    <span
      className="inline-flex items-center gap-[6px]"
      role="img"
      aria-label={t('desk_write_characters_left', '{{count}} characters left', { count: left })}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r={r} fill="none" stroke="var(--desk-border)" strokeWidth="2.2" />
        <circle
          cx="10"
          cy="10"
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray={`${filled * circumference} ${circumference}`}
          transform="rotate(-90 10 10)"
        />
      </svg>
      {left <= 20 && (
        <span aria-hidden="true" className="text-[12px] font-[700]" style={{ color: tone }}>
          {left}
        </span>
      )}
    </span>
  );
};

// The thread being written: one box per post, as it will read on X
// (Paper "Write — thread, quote, image").
export const DeskWriteComposer: FC<{
  parts: WritePart[];
  quoteUrl: string;
  showQuote: boolean;
  channel: WriteChannel;
  readOnly?: boolean;
  onText: (index: number, text: string) => void;
  onAddPart: (after: number) => void;
  onRemovePart: (index: number) => void;
  onMovePart: (from: number, to: number) => void;
  onPickMedia: (index: number) => void;
  onRemoveMedia: (index: number, mediaId: string) => void;
  onAlt: (index: number, mediaId: string, alt: string) => void;
  onQuoteUrl: (url: string) => void;
  onFocusPart: (index: number) => void;
  focusRequest: { index: number; at: 'start' | 'end'; n: number } | null;
}> = ({
  parts,
  quoteUrl,
  showQuote,
  channel,
  readOnly,
  onText,
  onAddPart,
  onRemovePart,
  onMovePart,
  onPickMedia,
  onRemoveMedia,
  onAlt,
  onQuoteUrl,
  onFocusPart,
  focusRequest,
}) => {
  const t = useT();
  const boxes = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [altFor, setAltFor] = useState<{ index: number; media: WriteMedia } | null>(null);

  // focus a part when the page asks (a new part, a removed one, a move)
  useEffect(() => {
    if (!focusRequest) {
      return;
    }
    const el = boxes.current[parts[focusRequest.index]?.key];
    if (el) {
      el.focus();
      const at = focusRequest.at === 'start' ? 0 : el.value.length;
      el.setSelectionRange(at, at);
    }
  }, [focusRequest]);

  return (
    <div className="flex flex-col" aria-label={t('desk_write_thread', 'Thread')} role="list">
      {parts.map((part, index) => {
        const limit = partLimit(index, quoteUrl);
        const used = countLength('x', part.text);
        const links = channel.stripLinks ? findLinks(part.text) : [];
        const last = index === parts.length - 1;
        return (
          <div
            key={part.key}
            role="listitem"
            aria-label={t('desk_write_post_n', 'Post {{n}} of {{total}}', { n: index + 1, total: parts.length })}
            onDragOver={(e) => {
              if (dragFrom === null) {
                return;
              }
              e.preventDefault();
              setDragOver(index);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragFrom !== null && dragFrom !== index) {
                onMovePart(dragFrom, index);
              }
              setDragFrom(null);
              setDragOver(null);
            }}
            className={clsx(
              'group/part relative flex gap-[12px] rounded-[12px] -mx-[8px] px-[8px]',
              dragOver === index && dragFrom !== index && 'bg-desk-accent-soft',
              dragFrom === index && 'opacity-50'
            )}
          >
            <div className="flex flex-col items-center pt-[4px]">
              <DeskAvatar name={channel.name} src={channel.picture} size={40} />
              {!last && <span aria-hidden="true" className="flex-1 w-[2px] my-[6px] bg-desk-border" />}
            </div>
            <div className="flex-1 min-w-0 flex flex-col pb-[20px]">
              <div className="flex items-center gap-[6px] text-[15px]">
                <span className="font-[700] text-desk-text truncate">{channel.name}</span>
                <span className="font-[500] text-desk-muted truncate">{channel.handle}</span>
              </div>
              <DeskAutosizeTextarea
                ref={(el) => {
                  boxes.current[part.key] = el;
                }}
                tone="editor"
                minRows={index === 0 ? 2 : 1}
                value={part.text}
                readOnly={readOnly}
                data-write-part={index}
                aria-label={t('desk_write_post_text', 'Text of post {{n}}', { n: index + 1 })}
                placeholder={
                  index === 0
                    ? t('desk_write_placeholder', 'What do you want to say?')
                    : t('desk_write_placeholder_next', 'Keep going…')
                }
                onFocus={() => onFocusPart(index)}
                onChange={(e) => onText(index, e.target.value)}
                onKeyDown={(e) => {
                  // Backspace in an empty post removes it
                  if (
                    e.key === 'Backspace' &&
                    !part.text &&
                    !part.media.length &&
                    parts.length > 1 &&
                    !readOnly
                  ) {
                    e.preventDefault();
                    onRemovePart(index);
                  }
                }}
              />
              {!!part.media.length && (
                <DeskMediaRow
                  media={part.media}
                  onRemove={readOnly ? undefined : (id) => onRemoveMedia(index, id)}
                  onAlt={readOnly ? undefined : (media) => setAltFor({ index, media })}
                />
              )}
              {index === 0 && showQuote && (
                <DeskQuoteField value={quoteUrl} onChange={onQuoteUrl} readOnly={readOnly} />
              )}
              {!!links.length && (
                <p
                  role="note"
                  className="mt-[8px] px-[10px] py-[6px] rounded-[8px] bg-desk-warning-soft text-desk-warning text-[13px] font-[600]"
                >
                  {t('desk_write_link_warning', 'This channel removes links when the post is saved, so these won’t be posted:')}{' '}
                  <span className="break-all">{links.join(', ')}</span>.{' '}
                  {t('desk_write_link_warning_hint', 'Put the link in a quote or a reply instead.')}
                </p>
              )}
              <div className="mt-[8px] flex items-center gap-[4px] text-desk-muted">
                <DeskCharacterRing used={used} limit={limit} />
                {parts.length > 1 && (
                  <span className="ms-[4px] text-[12px] font-[700]">#{index + 1}</span>
                )}
                {!readOnly && (
                  <>
                    <DeskTooltip content={t('desk_write_add_image', 'Add image')} shortcut="⌥I" describe={false}>
                      <DeskIconButton
                        size="sm"
                        icon="media"
                        className="ms-[6px]"
                        label={t('desk_write_add_image_to', 'Add image to post {{n}}', { n: index + 1 })}
                        disabled={mediaFull(part)}
                        onClick={() => onPickMedia(index)}
                      />
                    </DeskTooltip>
                    <DeskTooltip content={t('desk_write_add_post', 'Add post')} shortcut="⌘↵" describe={false}>
                      <DeskIconButton
                        size="sm"
                        icon="plus"
                        label={t('desk_write_add_post_after', 'Add a post after post {{n}}', { n: index + 1 })}
                        onClick={() => onAddPart(index)}
                      />
                    </DeskTooltip>
                    {parts.length > 1 && (
                      <>
                        <span
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', String(index));
                            setDragFrom(index);
                          }}
                          onDragEnd={() => {
                            setDragFrom(null);
                            setDragOver(null);
                          }}
                          title={t('desk_write_drag', 'Drag to reorder (⌥↑ ⌥↓)')}
                          aria-hidden="true"
                          className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-[8px] cursor-grab hover:bg-desk-subtle hover:text-desk-text"
                        >
                          <DeskIcon name="grip" />
                        </span>
                        <DeskIconButton
                          size="sm"
                          icon="trash"
                          label={t('desk_write_remove_post', 'Remove post {{n}}', { n: index + 1 })}
                          onClick={() => onRemovePart(index)}
                        />
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <DeskAltDialog
        media={altFor?.media || null}
        onClose={() => setAltFor(null)}
        onSave={(alt) => {
          if (altFor) {
            onAlt(altFor.index, altFor.media.id, alt);
          }
          setAltFor(null);
        }}
      />
    </div>
  );
};

const DeskMediaRow: FC<{
  media: WriteMedia[];
  onRemove?: (id: string) => void;
  onAlt?: (media: WriteMedia) => void;
}> = ({ media, onRemove, onAlt }) => {
  const t = useT();
  const mediaDirectory = useMediaDirectory();
  return (
    <div className={clsx('mt-[10px] grid gap-[6px]', media.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
      {media.map((item) => (
        <div
          key={item.id}
          className={clsx(
            'relative overflow-hidden rounded-[14px] bg-desk-subtle shadow-[0_0_0_1px_var(--desk-border)]',
            media.length > 1 ? 'aspect-[4/3]' : 'aspect-[16/9]'
          )}
        >
          {isVideo(item) ? (
            <video src={mediaDirectory.set(item.path)} className="w-full h-full object-cover" muted preload="metadata" />
          ) : (
            <img src={mediaDirectory.set(item.thumbnail || item.path)} alt={item.alt || ''} className="w-full h-full object-cover" />
          )}
          {onAlt && !isVideo(item) && (
            <button
              type="button"
              onClick={() => onAlt(item)}
              aria-label={
                item.alt
                  ? t('desk_write_edit_alt', 'Edit alt text: {{alt}}', { alt: item.alt })
                  : t('desk_write_add_alt', 'Add alt text')
              }
              className={clsx(
                'absolute start-[10px] bottom-[10px] h-[24px] px-[8px] rounded-[6px] text-[12px] font-[700]',
                item.alt ? 'bg-[rgba(24,24,27,0.85)] text-white' : 'bg-[rgba(24,24,27,0.6)] text-white'
              )}
            >
              {item.alt ? t('desk_write_alt', 'ALT') : t('desk_write_alt_add', '+ ALT')}
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              aria-label={t('desk_write_remove_image', 'Remove image')}
              className="absolute end-[10px] top-[10px] w-[26px] h-[26px] inline-flex items-center justify-center rounded-full bg-[rgba(24,24,27,0.75)] text-white hover:bg-[rgba(24,24,27,0.9)]"
            >
              <DeskIcon name="close" size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
};

const DeskQuoteField: FC<{
  value: string;
  onChange: (url: string) => void;
  readOnly?: boolean;
}> = ({ value, onChange, readOnly }) => {
  const t = useT();
  const id = quotedPostId(value);
  const handle = /(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status/i.exec(value)?.[1];
  return (
    <div className="mt-[10px] flex flex-col gap-[8px]">
      <DeskInput
        data-write-quote
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        leading={<DeskIcon name="quote" />}
        aria-label={t('desk_write_quote_url', 'Quote a post: its link on X')}
        placeholder="https://x.com/someone/status/…"
        error={
          value.trim() && !id
            ? t('desk_write_quote_invalid', 'That isn’t a link to a post on X')
            : undefined
        }
      />
      {!!id && (
        <a
          href={value.trim()}
          target="_blank"
          rel="noreferrer"
          className="block rounded-[12px] px-[14px] py-[10px] shadow-[inset_0_0_0_1px_var(--desk-border)] hover:bg-desk-surface"
        >
          <span className="text-[14px] font-[700] text-desk-text">
            {handle && handle !== 'i' ? `@${handle}` : t('desk_write_quoted_post', 'Quoted post')}
          </span>
          <span className="text-[13px] font-[500] text-desk-muted"> · {t('desk_write_post_id', 'post {{id}}', { id })}</span>
        </a>
      )}
    </div>
  );
};

const DeskAltDialog: FC<{
  media: WriteMedia | null;
  onClose: () => void;
  onSave: (alt: string) => void;
}> = ({ media, onClose, onSave }) => {
  const t = useT();
  const mediaDirectory = useMediaDirectory();
  const [alt, setAlt] = useState('');
  useEffect(() => {
    setAlt(media?.alt || '');
  }, [media]);
  return (
    <DeskDialog
      open={!!media}
      onClose={onClose}
      title={t('desk_write_alt_title', 'Alt text')}
      description={t('desk_write_alt_description', 'Describe the image for people who can’t see it.')}
      footer={
        <>
          <DeskButton onClick={onClose}>{t('desk_cancel', 'Cancel')}</DeskButton>
          <DeskButton variant="primary" onClick={() => onSave(alt.trim())}>
            {t('desk_write_alt_save', 'Save')} <DeskKbd keys={['mod', 'enter']} />
          </DeskButton>
        </>
      }
    >
      <div className="flex flex-col gap-[12px]">
        {!!media && (
          <img
            src={mediaDirectory.set(media.thumbnail || media.path)}
            alt=""
            className="max-h-[160px] rounded-[10px] object-contain self-start"
          />
        )}
        <DeskAutosizeTextarea
          data-desk-autofocus
          value={alt}
          maxLength={1000}
          aria-label={t('desk_write_alt_title', 'Alt text')}
          onChange={(e) => setAlt(e.target.value)}
          onKeyDown={(e) => {
            // stopped here, like the media picker's ⌘↵: Write's ⌘↵ would
            // queue the post once the dialog has closed
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              e.nativeEvent.stopImmediatePropagation();
              onSave(alt.trim());
            }
          }}
        />
      </div>
    </DeskDialog>
  );
};
