'use client';

import { KeyboardEvent, ReactNode, useId, useRef } from 'react';
import clsx from 'clsx';

export interface DeskTabItem<T extends string> {
  value: T;
  label: ReactNode;
}

export interface DeskTabsProps<T extends string> {
  items: DeskTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  // `underline` for page sections, `segmented` for compact toggles.
  variant?: 'underline' | 'segmented';
  // ids of the tabpanel each tab controls, when the page renders panels
  panelIds?: Partial<Record<T, string>>;
  className?: string;
}

// ARIA tablist with roving tabindex: arrow keys move between tabs.
export const DeskTabs = <T extends string>({
  items,
  value,
  onChange,
  label,
  variant = 'underline',
  panelIds,
  className,
}: DeskTabsProps<T>) => {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      return;
    }
    e.preventDefault();
    const at = items.findIndex((i) => i.value === value);
    const dir = document.dir === 'rtl' ? -1 : 1;
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
        ? items.length - 1
        : (at + (e.key === 'ArrowRight' ? dir : -dir) + items.length) % items.length;
    onChange(items[next].value);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={clsx(
        'flex',
        variant === 'underline'
          ? 'gap-[18px] border-b border-desk-border'
          : 'gap-[2px] p-[2px] rounded-[8px] bg-desk-subtle',
        className
      )}
    >
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            id={`${id}-${item.value}`}
            aria-selected={selected}
            aria-controls={panelIds?.[item.value]}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.value)}
            className={clsx(
              'text-[13px] font-[600] transition-colors',
              variant === 'underline'
                ? clsx(
                    'pb-[8px] -mb-px border-b-2',
                    selected
                      ? 'border-desk-accent text-desk-text'
                      : 'border-transparent text-desk-muted hover:text-desk-text'
                  )
                : clsx(
                    'flex-1 px-[12px] py-[4px] rounded-[6px]',
                    selected
                      ? 'bg-desk-bg text-desk-text shadow-[var(--desk-shadow-sm)]'
                      : 'text-desk-muted hover:text-desk-text'
                  )
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
};
