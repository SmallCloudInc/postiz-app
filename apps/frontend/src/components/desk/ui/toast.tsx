'use client';

import { FC, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import EventEmitter from 'events';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

type DeskToastTone = 'success' | 'warning';

interface DeskToastItem {
  id: number;
  text: string;
  tone: DeskToastTone;
  action?: { label: string; run: () => void };
}

// Same pattern as the shared Toaster (an emitter plus one mounted
// renderer), styled for the desk: a dark pill at the bottom, with an
// optional action such as Undo.
const emitter = new EventEmitter();
let nextId = 1;

export const useDeskToast = () => {
  const show = useCallback(
    (tone: DeskToastTone, text: string, action?: DeskToastItem['action']) =>
      emitter.emit('show', { id: nextId++, text, tone, action }),
    []
  );
  return {
    success: useCallback(
      (text: string, action?: DeskToastItem['action']) => show('success', text, action),
      [show]
    ),
    warning: useCallback(
      (text: string, action?: DeskToastItem['action']) => show('warning', text, action),
      [show]
    ),
  };
};

export interface DeskToastAction {
  label: string;
  run?: () => void;
  // a link, opened in a new tab
  href?: string;
  disabled?: boolean;
}

const dots = {
  success: '#4cc38a',
  warning: '#e5b454',
  danger: '#f2777a',
  progress: '#a9bbff',
};
const actionClass =
  'px-[6px] py-[2px] rounded-[6px] whitespace-nowrap text-[13px] font-[700] text-[#a9bbff] hover:bg-white/10 disabled:opacity-45';

export const DeskToastPill: FC<{
  tone: keyof typeof dots;
  text: string;
  // what the toast is about, muted and cut to one line
  detail?: string;
  actions?: DeskToastAction[];
  onClose: () => void;
}> = ({ tone, text, detail, actions, onClose }) => {
  const t = useT();
  return (
    <div className="pointer-events-auto max-w-[calc(100vw-32px)] flex items-center gap-[10px] ps-[14px] pe-[10px] py-[10px] rounded-[10px] bg-desk-text text-desk-bg shadow-[var(--desk-shadow-lg)]">
      <span
        aria-hidden="true"
        className="w-[8px] h-[8px] rounded-full shrink-0"
        style={{ background: dots[tone] }}
      />
      <span className="text-[13px] font-[600]">{text}</span>
      {!!detail && (
        <span className="hidden sm:block max-w-[200px] truncate text-[13px] font-[500] opacity-70">{detail}</span>
      )}
      {!!actions?.length && (
        <span className="ms-[6px] flex items-center gap-[4px]">
          {actions.map(({ label, run, href, disabled }) =>
            href ? (
              <a key={label} href={href} target="_blank" rel="noreferrer" className={actionClass}>
                {label}
              </a>
            ) : (
              <button key={label} type="button" disabled={disabled} onClick={run} className={actionClass}>
                {label}
              </button>
            )
          )}
        </span>
      )}
      <button
        type="button"
        aria-label={t('desk_close', 'Close')}
        onClick={onClose}
        className="w-[22px] h-[22px] shrink-0 inline-flex items-center justify-center rounded-[6px] opacity-70 hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
};

// children: toasts that stay until they are done (the publish toasts),
// stacked above the passing one
export const DeskToaster: FC<{ children?: ReactNode }> = ({ children }) => {
  const [toast, setToast] = useState<DeskToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const onShow = (item: DeskToastItem) => {
      setToast(item);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setToast(null), 4200);
    };
    emitter.on('show', onShow);
    return () => {
      emitter.off('show', onShow);
      clearTimeout(timer.current);
    };
  }, []);

  const action = toast?.action;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[24px] start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-[70] w-max flex flex-col items-center gap-[8px] pointer-events-none"
    >
      {children}
      {toast && (
        <DeskToastPill
          key={toast.id}
          tone={toast.tone}
          text={toast.text}
          actions={
            action && [
              {
                label: action.label,
                run: () => {
                  action.run();
                  setToast(null);
                },
              },
            ]
          }
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
};
