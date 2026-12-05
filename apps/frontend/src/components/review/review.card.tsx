'use client';

import { FC, useCallback, useState } from 'react';
import clsx from 'clsx';
import { useDrag } from 'react-dnd';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';

// The board shows every time on Eastern Time, whatever the user's timezone;
// the API stores them in UTC.
export const REVIEW_TIMEZONE = 'America/Toronto';

export const REVIEW_VARIANTS = ['A', 'B', 'C'] as const;
export type ReviewVariant = (typeof REVIEW_VARIANTS)[number];

// statuses whose variant can still change, REPLANNABLE_STATUSES in
// ReviewsService (which checks it again)
const VARIANT_STATUSES = ['planned', 'flagged', 'revising'];
// statuses whose text can still be edited, EDITABLE_STATUSES in
// ReviewsService (which checks it again)
const EDIT_STATUSES = [...VARIANT_STATUSES, 'edited'];

// the drag type of a card, the board's slots accept it
export const REVIEW_CARD_DRAG = 'review-card';
export interface ReviewCardDragItem {
  postId: string;
  plannedSlot: string;
}

export interface ReviewPost {
  postId: string;
  status: string;
  variants: Partial<Record<ReviewVariant, string>>;
  selectedVariant: ReviewVariant;
  originalText: string;
  approvedText: string | null;
  plannedSlot: string;
  integrationId: string;
  state: string;
  publishDate: string;
}

interface ReviewIntegration {
  id: string;
  name: string;
  picture?: string;
  identifier?: string;
  display?: string;
}

const slotTime = new Intl.DateTimeFormat('en-US', {
  timeZone: REVIEW_TIMEZONE,
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

export const ReviewCard: FC<{
  post: ReviewPost;
  integration?: ReviewIntegration;
  saving: boolean;
  // any card on the board is saving
  busy: boolean;
  onSelectVariant: (variant: ReviewVariant) => void;
  // resolves with the error to show, or nothing once saved
  onEditText: (content: string) => Promise<string | void>;
}> = ({ post, integration, saving, busy, onSelectVariant, onEditText }) => {
  const t = useT();
  const text = post.approvedText ?? post.variants[post.selectedVariant] ?? '';
  const canChange =
    post.state === 'DRAFT' && VARIANT_STATUSES.includes(post.status);
  const canEdit = post.state === 'DRAFT' && EDIT_STATUSES.includes(post.status);
  const [draft, setDraft] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  // single drafts only, ReviewsService.moveSlot checks it again
  const canMove = post.state === 'DRAFT' && !busy && draft === null;

  const [{ dragging }, dragRef, previewRef] = useDrag(
    () => ({
      type: REVIEW_CARD_DRAG,
      item: { postId: post.postId, plannedSlot: post.plannedSlot },
      canDrag: canMove,
      collect: (monitor) => ({
        dragging: monitor.isDragging(),
      }),
    }),
    [post.postId, post.plannedSlot, canMove]
  );

  const startEdit = useCallback(() => {
    setDraft(text);
    setEditError(null);
  }, [text]);

  const cancelEdit = useCallback(() => {
    setDraft(null);
    setEditError(null);
  }, []);

  const saveEdit = useCallback(async () => {
    if (draft === null) {
      return;
    }
    if (draft.trim() === text.trim()) {
      cancelEdit();
      return;
    }
    const error = await onEditText(draft);
    if (error) {
      setEditError(error);
      return;
    }
    cancelEdit();
  }, [draft, text, onEditText, cancelEdit]);

  return (
    <div
      // @ts-expect-error react-dnd's connector isn't typed as a ref
      ref={previewRef}
      className={clsx(
        'bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] mobile:p-[14px] flex flex-col gap-[16px]',
        dragging && 'opacity-40'
      )}
    >
      <div className="flex items-center gap-[8px] text-[14px]">
        {post.state === 'DRAFT' && (
          <div
            // @ts-expect-error react-dnd's connector isn't typed as a ref
            ref={dragRef}
            title={t('review_drag_to_move', 'Drag to another time')}
            aria-label={t('review_drag_to_move', 'Drag to another time')}
            className={clsx(
              'select-none text-textItemBlur leading-none tracking-[-2px]',
              canMove ? 'cursor-grab' : 'opacity-40 cursor-not-allowed'
            )}
          >
            ⋮⋮
          </div>
        )}
        <div className="font-[600]">
          {slotTime.format(new Date(post.plannedSlot))}
        </div>
        <div className="flex-1" />
        <div className="inline-flex items-center rounded-full h-[22px] px-[10px] text-[12px] font-bold uppercase tracking-wide bg-newBgColor border border-newTableBorder">
          {post.status}
        </div>
      </div>

      <div className="flex gap-[12px]">
        <div className="flex shrink-0 rounded-full relative w-[44px] h-[44px]">
          <img
            className="w-full h-full bg-newBgColor aspect-square rounded-full"
            alt={integration?.name || ''}
            src={integration?.picture || '/no-picture.jpg'}
          />
          {!!integration?.identifier && (
            <PlatformIcon
              identifier={integration.identifier}
              size={20}
              className="absolute -end-[5px] -bottom-[5px]"
              iconClassName="w-[20px] h-[20px] bg-newBgColor aspect-square rounded-full"
              markClassName="bg-newBgColorInner"
            />
          )}
        </div>
        <div className="flex-1 flex flex-col gap-[6px] min-w-0">
          <div className="flex flex-wrap items-center gap-x-[6px]">
            <span className="text-[15px] font-[700] break-all">
              {integration?.name || t('review_unknown_channel', 'Channel')}
            </span>
            {!!integration?.display && (
              <span className="text-[15px] text-textItemBlur break-all">
                @{integration.display}
              </span>
            )}
          </div>
          {draft === null ? (
            <div
              dir="auto"
              className="text-[15px] leading-[22px] whitespace-pre-wrap break-words"
            >
              {text}
            </div>
          ) : (
            <div className="flex flex-col gap-[8px]">
              <textarea
                dir="auto"
                autoFocus
                value={draft}
                disabled={saving}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setEditError(null);
                }}
                className="bg-newBgColor border border-newTableBorder rounded-[8px] p-[10px] text-[15px] leading-[22px] text-textColor outline-none min-h-[120px] resize-y"
              />
              {!!editError && (
                <div className="text-red-500 text-[13px]">{editError}</div>
              )}
              <div className="flex items-center gap-[8px]">
                <button
                  type="button"
                  disabled={saving || busy || !draft.trim()}
                  onClick={saveEdit}
                  className="h-[32px] px-[14px] rounded-[8px] bg-btnPrimary text-white text-[14px] font-[600] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {t('review_save', 'Save')}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={cancelEdit}
                  className="h-[32px] px-[14px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor text-[14px]"
                >
                  {t('review_cancel', 'Cancel')}
                </button>
              </div>
            </div>
          )}
          {post.approvedText !== null &&
            post.approvedText !== post.originalText && (
              <details className="text-[13px] text-textItemBlur">
                <summary className="cursor-pointer select-none">
                  {t('review_original_text', 'Original draft')}
                </summary>
                <div
                  dir="auto"
                  className="mt-[6px] whitespace-pre-wrap break-words"
                >
                  {post.originalText}
                </div>
              </details>
            )}
        </div>
      </div>

      <div className="flex items-center gap-[8px]">
        <div className="text-[13px] text-textItemBlur">
          {t('review_hook', 'Hook')}
        </div>
        <div className="flex rounded-[8px] border border-newTableBorder overflow-hidden">
          {REVIEW_VARIANTS.map((variant) => {
            const selected = post.selectedVariant === variant;
            const disabled =
              !post.variants[variant] ||
              (!selected && (!canChange || busy || draft !== null));
            return (
              <button
                key={variant}
                type="button"
                disabled={disabled}
                aria-pressed={selected}
                title={post.variants[variant] || ''}
                onClick={() => onSelectVariant(variant)}
                className={clsx(
                  'w-[40px] h-[32px] text-[14px] font-[600] border-e border-newTableBorder last:border-e-0',
                  selected ? 'bg-btnPrimary text-white' : 'hover:bg-newBgColor',
                  disabled && !selected && 'opacity-40 cursor-not-allowed'
                )}
              >
                {variant}
              </button>
            );
          })}
        </div>
        <div className="flex-1" />
        {canEdit && draft === null && (
          <button
            type="button"
            disabled={busy}
            onClick={startEdit}
            className="h-[32px] px-[14px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor text-[14px] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('review_edit', 'Edit')}
          </button>
        )}
        {saving && (
          <div className="text-[13px] text-textItemBlur">
            {t('review_saving', 'Saving…')}
          </div>
        )}
      </div>
    </div>
  );
};
