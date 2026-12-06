'use client';

import { FC, ReactNode } from 'react';
import clsx from 'clsx';

// ProgressBar, Skeleton and EmptyState: the "waiting" and "nothing yet"
// states every desk page needs.

export const DeskProgressBar: FC<{
  value: number;
  max?: number;
  label: string;
  showValue?: boolean;
}> = ({ value, max = 100, label, showValue }) => {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="flex flex-col gap-[6px]">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        className="h-[6px] rounded-full bg-desk-subtle overflow-hidden"
      >
        <div
          className="h-full rounded-full bg-desk-accent transition-[width]"
          style={{ width: `${pct}%` }}
        />
      </div>
      {showValue && (
        <div className="text-[12px] font-[500] text-desk-muted">
          {label} · {Math.round(pct)}%
        </div>
      )}
    </div>
  );
};

export const DeskSkeleton: FC<{ className?: string; lines?: number }> = ({
  className,
  lines = 1,
}) => (
  <div aria-hidden="true" className={clsx('flex flex-col gap-[8px]', className)}>
    {Array.from({ length: lines }).map((_, i) => (
      <div
        key={i}
        className="desk-skeleton h-[12px] rounded-[6px] bg-desk-subtle"
        style={{ width: lines > 1 && i === lines - 1 ? '55%' : '100%' }}
      />
    ))}
  </div>
);

export const DeskEmptyState: FC<{
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}> = ({ title, description, action }) => (
  <div className="flex flex-col items-center text-center gap-[8px] px-[24px] py-[32px] rounded-[12px] border border-dashed border-desk-border">
    <div className="text-[15px] font-[700] text-desk-text">{title}</div>
    {description && (
      <div className="text-[13px] leading-[19px] font-[500] text-desk-muted max-w-[320px]">
        {description}
      </div>
    )}
    {action && <div className="pt-[4px]">{action}</div>}
  </div>
);
