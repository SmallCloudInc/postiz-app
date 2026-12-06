'use client';

import { ButtonHTMLAttributes, forwardRef } from 'react';
import clsx from 'clsx';

export type DeskButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type DeskButtonSize = 'sm' | 'md' | 'lg';

const variants: Record<DeskButtonVariant, string> = {
  primary: 'bg-desk-accent text-desk-on-accent font-[700] hover:opacity-90',
  secondary:
    'bg-desk-bg text-desk-text shadow-[inset_0_0_0_1px_var(--desk-border)] hover:bg-desk-surface',
  ghost: 'text-desk-text hover:bg-desk-subtle',
  danger: 'bg-desk-danger text-desk-on-accent font-[700] hover:opacity-90',
};

const sizes: Record<DeskButtonSize, string> = {
  sm: 'h-[28px] px-[10px] text-[12px]',
  md: 'h-[34px] px-[12px] text-[13px]',
  lg: 'h-[40px] px-[16px] text-[14px]',
};

export interface DeskButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: DeskButtonVariant;
  size?: DeskButtonSize;
  loading?: boolean;
}

export const DeskButton = forwardRef<HTMLButtonElement, DeskButtonProps>(
  (
    {
      variant = 'secondary',
      size = 'md',
      loading,
      disabled,
      className,
      children,
      type = 'button',
      ...props
    },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        'inline-flex items-center justify-center gap-[6px] rounded-[8px] font-[600] whitespace-nowrap transition-colors select-none',
        'disabled:opacity-45 disabled:pointer-events-none',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
);
DeskButton.displayName = 'DeskButton';
