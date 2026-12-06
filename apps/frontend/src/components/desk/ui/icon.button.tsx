'use client';

import { ButtonHTMLAttributes, forwardRef } from 'react';
import clsx from 'clsx';
import { DeskIcon, DeskIconName } from '@gitroom/frontend/components/desk/desk.icons';

export interface DeskIconButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: DeskIconName;
  // Required: the button has no visible text.
  label: string;
  size?: 'sm' | 'md';
  bordered?: boolean;
  active?: boolean;
}

export const DeskIconButton = forwardRef<HTMLButtonElement, DeskIconButtonProps>(
  (
    { icon, label, size = 'md', bordered, active, className, type = 'button', ...props },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={clsx(
        'inline-flex items-center justify-center rounded-[8px] text-desk-muted hover:text-desk-text hover:bg-desk-subtle transition-colors',
        'disabled:opacity-45 disabled:pointer-events-none',
        size === 'sm' ? 'w-[28px] h-[28px]' : 'w-[32px] h-[32px]',
        bordered && 'shadow-[inset_0_0_0_1px_var(--desk-border)]',
        active && 'bg-desk-subtle text-desk-text',
        className
      )}
      {...props}
    >
      <DeskIcon name={icon} />
    </button>
  )
);
DeskIconButton.displayName = 'DeskIconButton';
