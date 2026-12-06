'use client';

import { FC, HTMLAttributes, ReactNode } from 'react';
import clsx from 'clsx';

export const DeskCard: FC<
  HTMLAttributes<HTMLDivElement> & { padded?: boolean; muted?: boolean }
> = ({ padded = true, muted, className, ...props }) => (
  <div
    className={clsx(
      'rounded-[12px]',
      muted
        ? 'bg-desk-surface'
        : 'bg-desk-bg shadow-[0_0_0_1px_var(--desk-border)]',
      padded && 'p-[16px]',
      className
    )}
    {...props}
  />
);

// One row of a list: leading slot, title + description, trailing meta.
// Pass `onClick` to make the whole row a button.
export const DeskListRow: FC<{
  leading?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
}> = ({ leading, title, description, trailing, selected, onClick }) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      aria-current={selected || undefined}
      className={clsx(
        'w-full flex items-center gap-[12px] px-[12px] py-[10px] rounded-[10px] text-start',
        selected ? 'bg-desk-surface' : onClick && 'hover:bg-desk-surface'
      )}
    >
      {leading && <span className="flex shrink-0">{leading}</span>}
      <span className="flex-1 min-w-0 flex flex-col">
        <span className="text-[14px] font-[600] text-desk-text truncate">{title}</span>
        {description && (
          <span className="text-[13px] font-[500] text-desk-muted truncate">
            {description}
          </span>
        )}
      </span>
      {trailing && (
        <span className="shrink-0 text-[12px] font-[600] text-desk-muted">{trailing}</span>
      )}
    </Tag>
  );
};
