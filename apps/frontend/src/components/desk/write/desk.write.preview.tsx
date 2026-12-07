'use client';

import { FC, Fragment, ReactNode } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { stripLinks } from '@gitroom/helpers/utils/strip.links';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import {
  isVideo,
  quotedPostId,
  WriteChannel,
  WritePart,
} from '@gitroom/frontend/components/desk/write/desk.write.composer';
import type { IdeaDetail, IdeaVariation } from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';
import { ResearchItem } from '@gitroom/frontend/components/desk/write/desk.write.data';

// mentions, hashtags and links in the accent colour, as X shows them
export const highlight = (text: string): ReactNode[] =>
  text.split(/((?:https?:\/\/\S+)|(?:[@#][A-Za-z0-9_]+))/g).map((piece, i) =>
    i % 2 ? (
      <span key={i} className="text-desk-accent">
        {piece}
      </span>
    ) : (
      <Fragment key={i}>{piece}</Fragment>
    )
  );

// The thread as it will read on X: what posts, after the channel's link
// stripping, with its images and the quote card.
export const DeskWritePreview: FC<{
  parts: WritePart[];
  quoteUrl: string;
  channel: WriteChannel;
}> = ({ parts, quoteUrl, channel }) => {
  const t = useT();
  const mediaDirectory = useMediaDirectory();
  const quoteId = quotedPostId(quoteUrl);
  const quoteHandle = /(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status/i.exec(quoteUrl)?.[1];
  const shown = parts.filter((p, i) => i === 0 || p.text.trim() || p.media.length);
  return (
    <section aria-label={t('desk_write_preview_label', 'Preview on X')} className="flex flex-col gap-[10px]">
      <h2 className="text-[12px] font-[700] uppercase tracking-[0.04em] text-desk-muted">
        {t('desk_write_preview_on_x', 'Preview on X')}
      </h2>
      <div className="rounded-[12px] bg-desk-bg shadow-[0_0_0_1px_var(--desk-border)] p-[14px] flex flex-col">
        {shown.map((part, index) => {
          const text = channel.stripLinks ? stripLinks(part.text) : part.text.trim();
          const last = index === shown.length - 1;
          return (
            <article key={part.key} className="flex gap-[10px]">
              <div className="flex flex-col items-center">
                <DeskAvatar name={channel.name} src={channel.picture} size={32} />
                {!last && <span aria-hidden="true" className="flex-1 w-[2px] my-[4px] bg-desk-border" />}
              </div>
              <div className={clsx('flex-1 min-w-0', !last && 'pb-[14px]')}>
                <div className="flex items-center gap-[4px] text-[13px]">
                  <span className="font-[700] text-desk-text truncate">{channel.name}</span>
                  <span className="font-[500] text-desk-muted truncate">
                    {channel.handle} · {t('desk_write_now', 'now')}
                  </span>
                </div>
                <p className="text-[14px] leading-[20px] font-[500] text-desk-text whitespace-pre-wrap break-words">
                  {text ? highlight(text) : <span className="text-desk-muted">{t('desk_write_empty_post', 'Empty post')}</span>}
                </p>
                {!!part.media.length && (
                  <div
                    className={clsx(
                      'mt-[8px] grid gap-[2px] overflow-hidden rounded-[12px] shadow-[0_0_0_1px_var(--desk-border)]',
                      part.media.length > 1 && 'grid-cols-2'
                    )}
                  >
                    {part.media.map((m, i) => (
                      <div
                        key={m.id}
                        className={clsx(
                          'bg-desk-subtle',
                          part.media.length === 1 ? 'aspect-[16/9]' : 'aspect-square',
                          part.media.length === 3 && i === 0 && 'row-span-2 aspect-auto'
                        )}
                      >
                        {isVideo(m) ? (
                          <video src={mediaDirectory.set(m.path)} className="w-full h-full object-cover" muted preload="metadata" />
                        ) : (
                          <img src={mediaDirectory.set(m.thumbnail || m.path)} alt={m.alt || ''} className="w-full h-full object-cover" />
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {index === 0 && !!quoteId && (
                  <div className="mt-[8px] rounded-[12px] px-[12px] py-[8px] shadow-[inset_0_0_0_1px_var(--desk-border)]">
                    <div className="text-[13px] font-[700] text-desk-text">
                      {quoteHandle && quoteHandle !== 'i' ? `@${quoteHandle}` : t('desk_write_quoted_post', 'Quoted post')}
                    </div>
                    <div className="text-[12px] font-[500] text-desk-muted truncate">{quoteUrl.trim()}</div>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};

// What Write was opened from (/write?research=<id>): the idea, never its
// text. Only the quote link is prefilled.
export const DeskWriteResearch: FC<{ item: ResearchItem }> = ({ item }) => {
  const t = useT();
  const source =
    item.kind === 'post'
      ? item.sourceUrl
      : item.threadUrl;
  return (
    <section
      aria-label={t('desk_write_research', 'Research')}
      className="rounded-[12px] bg-desk-bg shadow-[0_0_0_1px_var(--desk-border)] p-[14px] flex flex-col gap-[8px]"
    >
      <div className="flex items-center gap-[8px]">
        <h2 className="text-[12px] font-[700] uppercase tracking-[0.04em] text-desk-muted">
          {t('desk_write_from_research', 'From research')}
        </h2>
        {item.status === 'used' && <DeskBadge tone="success">{t('desk_write_research_used', 'Used')}</DeskBadge>}
      </div>
      {!!item.topic && <div className="text-[15px] font-[700] text-desk-text">{item.topic}</div>}
      {!!item.authorHandle && (
        <div className="text-[13px] font-[600] text-desk-muted">
          @{item.authorHandle}
          {item.authorFollowers
            ? ` · ${t('desk_write_followers', '{{followers}} followers', { followers: item.authorFollowers.toLocaleString() })}`
            : ''}
          {item.medianMultiple ? ` · ${item.medianMultiple}× median` : ''}
        </div>
      )}
      {!!item.whyFits && (
        <p className="text-[13px] leading-[19px] font-[500] text-desk-text">{item.whyFits}</p>
      )}
      {!!item.pointer && (
        <p className="text-[13px] leading-[19px] font-[500] text-desk-text">{item.pointer}</p>
      )}
      {!!item.material && (
        <p className="text-[13px] leading-[19px] font-[500] text-desk-muted">{item.material}</p>
      )}
      {!!item.metrics && !!Object.keys(item.metrics).length && (
        <div className="flex flex-wrap gap-[6px]">
          {Object.entries(item.metrics).map(([name, value]) => (
            <DeskBadge key={name}>
              {name} {value.toLocaleString()}
            </DeskBadge>
          ))}
        </div>
      )}
      {!!source && (
        <a href={source} target="_blank" rel="noreferrer" className="text-[13px] font-[700] text-desk-accent hover:underline truncate">
          {t('desk_write_open_source', 'Open the source post ↗')}
        </a>
      )}
    </section>
  );
};

// The idea a post was started from: what to keep in mind, the article's
// outline and the notes he ticked
export const DeskWriteIdea: FC<{ idea: IdeaDetail; variation: IdeaVariation }> = ({ idea, variation }) => {
  const t = useT();
  const notes = idea.notes.filter((note) => note.included);
  return (
    <section
      aria-label={t('desk_write_idea', 'Idea')}
      className="rounded-[12px] bg-desk-bg shadow-[0_0_0_1px_var(--desk-border)] p-[14px] flex flex-col gap-[8px]"
    >
      <h2 className="text-[12px] font-[700] uppercase tracking-[0.04em] text-desk-muted">
        {t('desk_write_from_idea', 'From your idea')}
      </h2>
      <Link
        href={`/ideas/${idea.id}/variations?view=${variation.output}`}
        className="text-[15px] font-[700] text-desk-text hover:underline break-words"
      >
        {idea.title}
      </Link>
      <div className="flex flex-wrap items-center gap-[6px] text-[13px] font-[600] text-desk-muted">
        {variation.angle}
        {!!variation.caution && <DeskBadge tone="warning">{variation.caution}</DeskBadge>}
      </div>
      {!!variation.outline && (
        <p className="text-[13px] leading-[19px] font-[500] text-desk-text whitespace-pre-wrap break-words">
          {variation.outline}
        </p>
      )}
      {!!notes.length && (
        <details className="text-[13px] leading-[19px] font-[500] text-desk-text">
          <summary className="cursor-pointer font-[600] text-desk-muted">
            {t('desk_ideas_note_count', '{{count}} notes', { count: notes.length })}
          </summary>
          <ul className="pt-[6px] flex flex-col gap-[6px]">
            {notes.map((note) => (
              <li key={note.id} className="break-words">
                {note.text}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};
