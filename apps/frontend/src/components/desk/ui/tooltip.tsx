'use client';

import { cloneElement, FC, ReactElement, ReactNode, useId, useState } from 'react';
import clsx from 'clsx';

// Shows on hover and keyboard focus, hides on Escape. The child is linked
// to the tip with aria-describedby, unless `describe` is false (the tip only
// repeats the child's own label).
export const DeskTooltip: FC<{
  content: ReactNode;
  shortcut?: ReactNode;
  side?: 'top' | 'bottom';
  describe?: boolean;
  children: ReactElement<{ 'aria-describedby'?: string }>;
}> = ({ content, shortcut, side = 'bottom', describe = true, children }) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      {cloneElement(children, {
        'aria-describedby': open && describe ? id : undefined,
      })}
      {open && (
        <span
          id={id}
          role="tooltip"
          aria-hidden={!describe || undefined}
          className={clsx(
            'absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-[60] whitespace-nowrap pointer-events-none',
            'flex items-center gap-[6px] px-[8px] py-[5px] rounded-[6px] bg-desk-text text-desk-bg text-[12px] font-[600]',
            side === 'bottom' ? 'top-[calc(100%+6px)]' : 'bottom-[calc(100%+6px)]'
          )}
        >
          {content}
          {shortcut && <span className="opacity-70 font-[700]">{shortcut}</span>}
        </span>
      )}
    </span>
  );
};
