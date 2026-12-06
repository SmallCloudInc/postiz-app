'use client';

import { FC, ReactNode, useEffect, useId, useRef } from 'react';
import clsx from 'clsx';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskKbd } from '@gitroom/frontend/components/desk/ui/kbd';
import { useDeskDialogBlocksShortcuts } from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export interface DeskDialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  // `alertdialog` for confirmations that need an answer.
  role?: 'dialog' | 'alertdialog';
  // Command-palette style: pinned near the top, no header.
  bare?: boolean;
  // Show the close button as an Esc key cap instead of an ×.
  escClose?: boolean;
}

// Built on the native <dialog>: modal focus trap, Escape and the backdrop
// come from the browser. While open, the desk's shortcuts do nothing.
export const DeskDialog: FC<DeskDialogProps> = ({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 420,
  role = 'dialog',
  bare,
  escClose,
}) => {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  useDeskDialogBlocksShortcuts(open);

  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    if (open && !el.open) {
      el.showModal();
      // focus the element marked data-desk-autofocus (the palette or a
      // search input), else the dialog body, so the close button doesn't
      // start focused
      (
        el.querySelector<HTMLElement>('[data-desk-autofocus]') ??
        (bare ? null : bodyRef.current)
      )?.focus();
    }
    if (!open && el.open) {
      el.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      role={role}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // a click on the backdrop lands on the <dialog> itself
        if (e.target === ref.current) {
          onClose();
        }
      }}
      style={{ width, maxWidth: 'calc(100vw - 32px)' }}
      className={clsx(
        'p-0 rounded-[14px] bg-desk-bg text-desk-text shadow-[var(--desk-shadow-lg),0_0_0_1px_var(--desk-border)]',
        bare && 'mt-[12vh]'
      )}
    >
      {open && (
        <div
          ref={bodyRef}
          className="flex flex-col outline-none"
          tabIndex={-1}
          data-desk-ring="off"
        >
          {bare ? (
            <h2 id={titleId} className="sr-only">
              {title}
            </h2>
          ) : (
            <div className="flex items-start gap-[12px] px-[24px] pt-[22px]">
              <div className="flex-1 flex flex-col gap-[6px]">
                <h2 id={titleId} className="text-[18px] font-[700] leading-[1.3]">
                  {title}
                </h2>
                {!!description && (
                  <p id={descId} className="text-[14px] leading-[21px] text-desk-muted">
                    {description}
                  </p>
                )}
              </div>
              {escClose ? (
                <button
                  type="button"
                  aria-label={t('desk_close', 'Close')}
                  onClick={onClose}
                  className="rounded-[5px] hover:opacity-80"
                >
                  <DeskKbd keys={['escape']} />
                </button>
              ) : (
                <DeskIconButton
                  icon="close"
                  size="sm"
                  label={t('desk_close', 'Close')}
                  onClick={onClose}
                />
              )}
            </div>
          )}
          {children && (
            <div className={clsx(!bare && 'px-[24px] pt-[16px]', !footer && !bare && 'pb-[24px]')}>
              {children}
            </div>
          )}
          {footer && (
            <div className="flex justify-end gap-[8px] px-[24px] py-[20px]">
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
};
