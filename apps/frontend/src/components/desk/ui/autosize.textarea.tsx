'use client';

import {
  forwardRef,
  TextareaHTMLAttributes,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';
import clsx from 'clsx';

export interface DeskAutosizeTextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  minRows?: number;
  // `editor` is the writing surface (18px / 30px); `field` is a form field.
  tone?: 'editor' | 'field';
}

// A textarea that grows with its content: no scrollbar, no library.
export const DeskAutosizeTextarea = forwardRef<
  HTMLTextAreaElement,
  DeskAutosizeTextareaProps
>(({ minRows = 2, tone = 'field', className, onChange, onFocus, value, ...props }, ref) => {
  const inner = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => inner.current as HTMLTextAreaElement);

  const resize = useCallback(() => {
    const el = inner.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    // 0 while hidden, such as in a dialog that isn't shown yet: `rows` sets the
    // height until it gets the focus
    if (el.scrollHeight) {
      el.style.height = `${el.scrollHeight}px`;
    }
  }, []);

  useLayoutEffect(resize, [value, resize]);

  return (
    <textarea
      ref={inner}
      rows={minRows}
      data-desk-ring="off"
      value={value}
      onChange={(e) => {
        resize();
        onChange?.(e);
      }}
      onFocus={(e) => {
        resize();
        onFocus?.(e);
      }}
      className={clsx(
        'w-full resize-none overflow-hidden bg-transparent text-desk-text placeholder:text-desk-muted',
        tone === 'editor'
          ? 'text-[18px] leading-[30px] font-[500] outline-none'
          : 'text-[14px] leading-[21px] font-[500] rounded-[8px] px-[12px] py-[8px] shadow-[inset_0_0_0_1px_var(--desk-border)] focus:shadow-[inset_0_0_0_1px_var(--desk-accent),0_0_0_3px_var(--desk-accent-soft)]',
        className
      )}
      {...props}
    />
  );
});
DeskAutosizeTextarea.displayName = 'DeskAutosizeTextarea';
