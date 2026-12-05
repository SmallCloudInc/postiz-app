'use client';

import { FC } from 'react';
import clsx from 'clsx';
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

export interface ReviewPost {
  postId: string;
  status: string;
  variants: Partial<Record<ReviewVariant, string>>;
  selectedVariant: ReviewVariant;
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
}> = ({ post, integration, saving, busy, onSelectVariant }) => {
  const t = useT();
  const text = post.variants[post.selectedVariant] || '';
  const canChange =
    post.state === 'DRAFT' && VARIANT_STATUSES.includes(post.status);

  return (
    <div className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] mobile:p-[14px] flex flex-col gap-[16px]">
      <div className="flex items-center gap-[8px] text-[14px]">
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
          <div
            dir="auto"
            className="text-[15px] leading-[22px] whitespace-pre-wrap break-words"
          >
            {text}
          </div>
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
              !post.variants[variant] || (!selected && (!canChange || busy));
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
        {saving && (
          <div className="text-[13px] text-textItemBlur">
            {t('review_saving', 'Saving…')}
          </div>
        )}
      </div>
    </div>
  );
};
