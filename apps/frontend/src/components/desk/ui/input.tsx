'use client';

import { forwardRef, InputHTMLAttributes, ReactNode, useId } from 'react';
import clsx from 'clsx';

export interface DeskInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  leading?: ReactNode;
}

export const DeskInput = forwardRef<HTMLInputElement, DeskInputProps>(
  ({ label, hint, error, leading, className, id, ...props }, ref) => {
    const autoId = useId();
    const inputId = id || autoId;
    const describedBy = error || hint ? `${inputId}-desc` : undefined;
    return (
      <div className={clsx('flex flex-col gap-[6px]', className)}>
        {!!label && (
          <label htmlFor={inputId} className="text-[13px] font-[600] text-desk-text">
            {label}
          </label>
        )}
        <div
          className={clsx(
            'flex items-center gap-[8px] h-[36px] px-[12px] rounded-[8px] bg-desk-bg',
            'focus-within:shadow-[inset_0_0_0_1px_var(--desk-accent),0_0_0_3px_var(--desk-accent-soft)]',
            error
              ? 'shadow-[inset_0_0_0_1px_var(--desk-danger)]'
              : 'shadow-[inset_0_0_0_1px_var(--desk-border)]'
          )}
        >
          {leading && <span className="text-desk-muted flex">{leading}</span>}
          <input
            ref={ref}
            id={inputId}
            data-desk-ring="off"
            aria-invalid={!!error || undefined}
            aria-describedby={describedBy}
            className="flex-1 min-w-0 bg-transparent text-[14px] font-[500] text-desk-text placeholder:text-desk-muted outline-none"
            {...props}
          />
        </div>
        {(error || hint) && (
          <div
            id={describedBy}
            className={clsx(
              'text-[12px] font-[600]',
              error ? 'text-desk-danger' : 'text-desk-muted'
            )}
          >
            {error || hint}
          </div>
        )}
      </div>
    );
  }
);
DeskInput.displayName = 'DeskInput';
