'use client';

import {
  createContext,
  FC,
  KeyboardEvent,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import clsx from 'clsx';

const PopoverContext = createContext<{ close: () => void }>({
  close: () => {},
});

export const useDeskPopover = () => useContext(PopoverContext);

export interface DeskPopoverProps {
  // Renders the trigger; spread `props` on the element that opens it.
  trigger: (props: {
    'aria-expanded': boolean;
    'aria-controls': string;
    'aria-haspopup': 'menu' | 'dialog';
    onClick: () => void;
  }) => ReactNode;
  children: ReactNode;
  align?: 'start' | 'end';
  role?: 'menu' | 'dialog';
  className?: string;
}

// Anchored panel under its trigger. Closes on Escape and outside click,
// and gives focus back to the trigger.
export const DeskPopover: FC<DeskPopoverProps> = ({
  trigger,
  children,
  align = 'start',
  role = 'dialog',
  className,
}) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    (root.current?.querySelector('[aria-controls]') as HTMLElement)?.focus();
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    const first = panel.current?.querySelector<HTMLElement>(
      '[role="menuitem"], button, [href], input, [tabindex]:not([tabindex="-1"])'
    );
    first?.focus();
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    if (role !== 'menu' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) {
      return;
    }
    e.preventDefault();
    const items = Array.from(
      panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || []
    );
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? at + 1 : at - 1;
    items[(next + items.length) % items.length]?.focus();
  };

  return (
    <PopoverContext.Provider value={{ close }}>
      <div ref={root} className="relative inline-flex" onKeyDown={onKeyDown}>
        {trigger({
          'aria-expanded': open,
          'aria-controls': id,
          'aria-haspopup': role,
          onClick: () => setOpen((o) => !o),
        })}
        {open && (
          <div
            ref={panel}
            id={id}
            role={role}
            className={clsx(
              'absolute top-[calc(100%+6px)] z-[50] min-w-[200px] rounded-[10px] bg-desk-bg p-[6px]',
              'shadow-[var(--desk-shadow-lg),0_0_0_1px_var(--desk-border)]',
              align === 'end' ? 'end-0' : 'start-0',
              className
            )}
          >
            {children}
          </div>
        )}
      </div>
    </PopoverContext.Provider>
  );
};

export const DeskMenuItem: FC<{
  children: ReactNode;
  onSelect?: () => void;
  danger?: boolean;
  trailing?: ReactNode;
}> = ({ children, onSelect, danger, trailing }) => {
  const { close } = useDeskPopover();
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      onClick={() => {
        onSelect?.();
        close();
      }}
      className={clsx(
        'w-full h-[32px] px-[10px] flex items-center gap-[8px] rounded-[6px] text-[13px] text-start hover:bg-desk-subtle focus:bg-desk-subtle',
        danger ? 'text-desk-danger font-[600]' : 'text-desk-text font-[500]'
      )}
    >
      <span className="flex-1">{children}</span>
      {trailing}
    </button>
  );
};

export const DeskMenuSeparator: FC = () => (
  <div role="separator" className="h-px bg-desk-border my-[4px]" />
);
