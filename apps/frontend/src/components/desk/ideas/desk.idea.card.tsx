'use client';

import { FC } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import {
  IdeaSummary,
  isUnanswered,
  isWaiting,
} from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';

// what a dragged card carries: its idea's id
export const IDEA_DRAG = 'application/x-desk-idea';

const IdeaBadge: FC<{ idea: IdeaSummary }> = ({ idea }) => {
  const t = useT();
  if (isUnanswered(idea.notesRequest) || isUnanswered(idea.variationsRequest)) {
    return <DeskBadge tone="warning">{t('desk_ideas_no_answer', 'No answer yet')}</DeskBadge>;
  }
  if (isWaiting(idea.notesRequest)) {
    return <DeskBadge tone="accent">{t('desk_ideas_gathering', 'Gathering notes')}</DeskBadge>;
  }
  if (isWaiting(idea.variationsRequest)) {
    return <DeskBadge tone="accent">{t('desk_ideas_writing', 'Writing variations')}</DeskBadge>;
  }
  // the posts made from it: what needs him first
  if (idea.postStates.includes('ERROR')) {
    return <DeskBadge tone="danger">{t('desk_ideas_failed', 'Failed')}</DeskBadge>;
  }
  if (idea.postStates.includes('DRAFT')) {
    return <DeskBadge tone="warning">{t('desk_ideas_editing', 'Editing')}</DeskBadge>;
  }
  if (idea.postStates.includes('QUEUE')) {
    return <DeskBadge tone="accent">{t('desk_ideas_scheduled', 'Scheduled')}</DeskBadge>;
  }
  if (idea.postStates.length) {
    return <DeskBadge tone="success">{t('desk_ideas_posted', 'Posted')}</DeskBadge>;
  }
  if (idea.variationCount) {
    return (
      <DeskBadge>{t('desk_ideas_variation_count', '{{count}} variations', { count: idea.variationCount })}</DeskBadge>
    );
  }
  if (idea.notesRequest?.status === 'done' && idea.noteCount) {
    return <DeskBadge tone="success">{t('desk_ideas_notes_ready', 'Notes ready')}</DeskBadge>;
  }
  return null;
};

// A card on the board. The title's link covers the whole card; the trash
// button shows on hover, on focus and on touch screens.
export const DeskIdeaCard: FC<{
  idea: IdeaSummary;
  dropAbove: boolean;
  onDelete: () => void;
}> = ({ idea, dropAbove, onDelete }) => {
  const t = useT();
  return (
    <article
      data-idea={idea.id}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(IDEA_DRAG, idea.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={clsx(
        'group relative p-[14px] flex flex-col gap-[6px] rounded-[10px] bg-desk-bg cursor-grab active:cursor-grabbing transition-shadow',
        dropAbove
          ? 'shadow-[0_-5px_0_-3px_var(--desk-accent),0_0_0_1px_var(--desk-border)]'
          : 'shadow-[0_0_0_1px_var(--desk-border)] hover:shadow-[0_6px_16px_rgba(24,24,27,0.12),0_0_0_1px_var(--desk-border)]'
      )}
    >
      <div className="flex items-start gap-[8px]">
        <h3 className="flex-1 min-w-0 text-[14px] leading-[20px] font-[700] text-desk-text line-clamp-3 break-words">
          <Link
            href={`/ideas/${idea.id}`}
            draggable={false}
            className="after:absolute after:inset-0 after:rounded-[10px]"
          >
            {idea.title}
          </Link>
        </h3>
        <DeskIconButton
          icon="trash"
          size="sm"
          label={t('desk_ideas_delete_named', 'Delete “{{title}}”', { title: idea.title })}
          onClick={onDelete}
          className="relative z-[1] -my-[4px] -me-[6px] shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        />
      </div>
      {!!idea.body.trim() && (
        <p className="text-[13px] leading-[19px] font-[500] text-desk-muted line-clamp-3 break-words">{idea.body}</p>
      )}
      <div className="pt-[6px] min-h-[28px] flex items-center gap-[10px] text-[12px] font-[600] text-desk-muted empty:hidden">
        {!!idea.labels.length && (
          <span className="truncate">
            {idea.labels[0]}
            {idea.labels.length > 1 && ` +${idea.labels.length - 1}`}
          </span>
        )}
        {!!idea.noteCount && (
          <span
            className="inline-flex items-center gap-[4px] shrink-0"
            aria-label={t('desk_ideas_note_count', '{{count}} notes', { count: idea.noteCount })}
          >
            <DeskIcon name="note" size={14} />
            {idea.noteCount}
          </span>
        )}
        <span className="ms-auto shrink-0">
          <IdeaBadge idea={idea} />
        </span>
      </div>
    </article>
  );
};
