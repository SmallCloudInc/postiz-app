'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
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

export const DeskToaster: FC = () => {
  const t = useT();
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

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[24px] start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-[70]"
    >
      {toast && (
        <div
          key={toast.id}
          className="flex items-center gap-[10px] ps-[14px] pe-[10px] py-[10px] rounded-[10px] bg-desk-text text-desk-bg shadow-[var(--desk-shadow-lg)]"
        >
          <span
            aria-hidden="true"
            className="w-[8px] h-[8px] rounded-full shrink-0"
            style={{ background: toast.tone === 'success' ? '#4cc38a' : '#e5b454' }}
          />
          <span className="text-[13px] font-[600]">{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.run();
                setToast(null);
              }}
              className="ms-[6px] px-[6px] py-[2px] rounded-[6px] text-[13px] font-[700] text-[#a9bbff] hover:bg-white/10"
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label={t('desk_close', 'Close')}
            onClick={() => setToast(null)}
            className="w-[22px] h-[22px] inline-flex items-center justify-center rounded-[6px] opacity-70 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
};
