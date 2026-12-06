'use client';

import { FC, RefObject } from 'react';
import { countLength } from '@gitroom/helpers/utils/count.length';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskAutosizeTextarea } from '@gitroom/frontend/components/desk/ui/autosize.textarea';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { keyLabel } from '@gitroom/frontend/components/desk/ui/kbd';
import {
  DeskCharacterRing,
  partLimit,
} from '@gitroom/frontend/components/desk/write/desk.write.composer';

// The box he writes a reply in, on Replies and on a Research idea. Nothing is
// drafted in it.
export const DeskReplyBox: FC<{
  author?: string;
  text: string;
  busy: boolean;
  handle: string;
  boxRef?: RefObject<HTMLTextAreaElement | null>;
  onText: (text: string) => void;
  onSend: () => void;
  onLater: () => void;
  // the button that doesn't send: Dismiss on Replies, Cancel on Research
  onLeave: () => void;
  leaveLabel: string;
}> = ({ author, text, busy, handle, boxRef, onText, onSend, onLater, onLeave, leaveLabel }) => {
  const t = useT();
  return (
    <div className="mt-[4px] rounded-[10px] bg-desk-bg px-[12px] py-[10px] shadow-[inset_0_0_0_1px_var(--desk-border)] focus-within:shadow-[inset_0_0_0_1px_var(--desk-accent),0_0_0_3px_var(--desk-accent-soft)]">
      <DeskAutosizeTextarea
        ref={boxRef}
        minRows={2}
        value={text}
        aria-label={t('desk_replies_box', 'Your reply to @{{handle}}', { handle: author })}
        placeholder={t('desk_replies_write', 'Write your reply')}
        className="!p-0 !shadow-none !rounded-none outline-none"
        onChange={(e) => onText(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
      />
      <div className="mt-[8px] flex flex-wrap items-center gap-[8px]">
        <DeskCharacterRing used={countLength('x', text)} limit={partLimit(1, '')} />
        {!!handle && (
          <span className="text-[12px] font-[600] text-desk-muted">
            {t('desk_replies_as', 'Replying as {{handle}}', { handle })}
          </span>
        )}
        <span className="ms-auto flex gap-[8px]">
          <DeskButton variant="ghost" disabled={busy} onClick={onLeave}>
            {leaveLabel}
          </DeskButton>
          <DeskButton disabled={busy || !text.trim()} onClick={onLater}>
            {t('desk_replies_later', 'Later')}
          </DeskButton>
          <DeskButton variant="primary" disabled={busy || !text.trim()} onClick={onSend}>
            {t('desk_replies_send_now', 'Send now')} {keyLabel('mod')}
            {keyLabel('enter')}
          </DeskButton>
        </span>
      </div>
    </div>
  );
};
