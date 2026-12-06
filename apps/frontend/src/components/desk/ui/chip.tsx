'use client';

import { FC, ReactNode } from 'react';
import clsx from 'clsx';

// Filter chip: a toggle button.
export const DeskChip: FC<{
  children: ReactNode;
  selected?: boolean;
  onClick?: () => void;
}> = ({ children, selected, onClick }) => (
  <button
    type="button"
    aria-pressed={!!selected}
    onClick={onClick}
    className={clsx(
      'h-[28px] px-[10px] inline-flex items-center gap-[6px] rounded-full text-[13px] font-[600] transition-colors',
      selected
        ? 'bg-desk-text text-desk-bg'
        : 'bg-desk-subtle text-desk-muted hover:text-desk-text'
    )}
  >
    {children}
  </button>
);

export type DeskBadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const tones: Record<DeskBadgeTone, string> = {
  neutral: 'bg-desk-subtle text-desk-muted',
  accent: 'bg-desk-accent-soft text-desk-accent',
  success: 'bg-desk-success-soft text-desk-success',
  warning: 'bg-desk-warning-soft text-desk-warning',
  danger: 'bg-desk-danger-soft text-desk-danger',
};

// Read-only status label.
export const DeskBadge: FC<{ children: ReactNode; tone?: DeskBadgeTone }> = ({
  children,
  tone = 'neutral',
}) => (
  <span
    className={clsx(
      'inline-flex items-center gap-[4px] px-[8px] py-[2px] rounded-full text-[12px] font-[700] whitespace-nowrap',
      tones[tone]
    )}
  >
    {children}
  </span>
);
