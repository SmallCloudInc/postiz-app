'use client';

import { FC, useCallback, useState } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { countLength } from '@gitroom/helpers/utils/count.length';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';
import { statsTime } from '@gitroom/frontend/components/review/review.card';

// a reply suggestion on the board, what GET /reviews returns in `replies`
export interface ReviewReply {
  postId: string;
  status: string;
  originalText: string;
  approvedText: string | null;
  // the reply as Social sent it, links kept
  plannedText: string | null;
  integrationId: string;
  state: string;
  targetPostId: string | null;
  targetUrl: string | null;
  targetText: string | null;
  authorHandle: string | null;
  authorFollowers: number | null;
  whyReply: string | null;
  // already_replied: another reply to the same post was sent
  flags: string[];
  // when it was sent, UTC; the reply's tweet once it is live
  publishDate: string;
  releaseURL: string | null;
  releaseId: string | null;
}

interface ReviewIntegration {
  id: string;
  name: string;
  picture?: string;
  identifier?: string;
  display?: string;
}

const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

// on the board: every reply card he didn't dismiss, sent ones included
export const isShownReply = (reply: ReviewReply) =>
  reply.status !== 'dismissed';

export const ReviewReplyCard: FC<{
  reply: ReviewReply;
  integration?: ReviewIntegration;
  saving: boolean;
  // any card on the board is saving
  busy: boolean;
  // Saves his edit of the draft, true once saved. Reply cards are edited on
  // the card, never in the post editor, which could schedule the draft as a
  // post of its own instead of a reply.
  onSave: (text: string) => Promise<boolean>;
  onDismiss: () => void;
  // publishes it now as a reply, after a confirm step
  onSend: () => void;
}> = ({ reply, integration, saving, busy, onSave, onDismiss, onSend }) => {
  const t = useT();
  // his edit, else the reply as Social planned it (links kept): what Send
  // publishes
  const text = reply.approvedText ?? reply.plannedText ?? reply.originalText;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  // counted the way the channel counts it, as in the post editor
  const length = countLength(
    integration?.identifier || '',
    editing ? draft : text
  );
  const canEdit = reply.state === 'DRAFT';
  const sent = reply.state === 'PUBLISHED';
  const alreadyReplied = reply.flags?.includes('already_replied');

  const startEditing = useCallback(() => {
    if (!canEdit) {
      return;
    }
    setDraft(text);
    setEditing(true);
  }, [canEdit, text]);

  const save = useCallback(async () => {
    if (!draft.trim() || draft === text) {
      setEditing(false);
      return;
    }
    if (await onSave(draft)) {
      setEditing(false);
    }
  }, [draft, text, onSave]);

  return (
    <div className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] mobile:p-[14px] flex flex-col gap-[16px]">
      <div className="flex items-center gap-[8px] text-[14px]">
        <div className="font-[600] break-all">
          {t('review_reply_to', 'Reply to')}{' '}
          {reply.targetUrl ? (
            <a
              href={reply.targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:no-underline"
            >
              @{reply.authorHandle}
            </a>
          ) : (
            <>@{reply.authorHandle}</>
          )}
        </div>
        {reply.authorFollowers !== null && (
          <div className="text-textItemBlur whitespace-nowrap">
            {t('review_reply_followers', '{{followers}} followers', {
              followers: compact.format(reply.authorFollowers),
            })}
          </div>
        )}
        <div className="flex-1" />
        {alreadyReplied && (
          <div
            className="inline-flex items-center rounded-full h-[22px] px-[10px] text-[12px] font-bold uppercase tracking-wide bg-newBgColor border border-newTableBorder text-red-400 whitespace-nowrap"
            title={t(
              'review_reply_already_replied_hint',
              'Another reply to this post was already sent'
            )}
          >
            {t('review_reply_already_replied', 'Already replied')}
          </div>
        )}
        <div className="inline-flex items-center rounded-full h-[22px] px-[10px] text-[12px] font-bold uppercase tracking-wide bg-newBgColor border border-newTableBorder">
          {reply.state === 'PUBLISHED'
            ? t('review_reply_sent', 'Sent')
            : reply.state === 'QUEUE'
            ? t('review_reply_sending', 'Sending')
            : reply.state === 'ERROR'
            ? t('review_reply_failed', 'Failed')
            : reply.status}
        </div>
      </div>

      {!!reply.targetText && (
        <div
          dir="auto"
          className="text-[14px] leading-[20px] text-textItemBlur whitespace-pre-wrap break-words border-s-[3px] border-newTableBorder ps-[12px] max-h-[240px] overflow-auto"
        >
          {reply.targetText}
        </div>
      )}

      {!!reply.whyReply && (
        <div className="text-[13px]">
          <span className="font-[600]">
            {t('review_reply_why', 'Why reply')}:
          </span>{' '}
          {reply.whyReply}
        </div>
      )}

      <div className="flex gap-[12px]">
        <div className="flex shrink-0 rounded-full relative w-[44px] h-[44px]">
          <img
            className="w-full h-full bg-newBgColor aspect-square rounded-full"
            alt={integration?.name || ''}
            src={integration?.picture || '/no-picture.jpg'}
          />
          {!!integration?.identifier && (
            <PlatformIcon
              identifier={integration.identifier}
              size={20}
              className="absolute -end-[5px] -bottom-[5px]"
              iconClassName="w-[20px] h-[20px] bg-newBgColor aspect-square rounded-full"
              markClassName="bg-newBgColorInner"
            />
          )}
        </div>
        <div className="flex-1 flex flex-col gap-[6px] min-w-0">
          {editing ? (
            <textarea
              dir="auto"
              autoFocus
              value={draft}
              disabled={saving}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={t('review_reply_draft', 'Reply draft')}
              className="bg-newBgColorInner text-[15px] leading-[22px] min-h-[110px] border border-newTableBorder rounded-[8px] p-[8px] text-textColor resize-y"
            />
          ) : (
            <button
              type="button"
              dir="auto"
              disabled={busy}
              onClick={startEditing}
              title={t('review_edit', 'Edit')}
              className="text-start text-[15px] leading-[22px] whitespace-pre-wrap break-words rounded-[8px] -m-[4px] p-[4px] hover:bg-newBgColor disabled:cursor-not-allowed"
            >
              {text}
            </button>
          )}
          {reply.approvedText !== null &&
            reply.approvedText !==
              (reply.plannedText ?? reply.originalText) && (
              <details className="text-[13px] text-textItemBlur">
                <summary className="cursor-pointer select-none">
                  {t('review_original_text', 'Original draft')}
                </summary>
                <div
                  dir="auto"
                  className="mt-[6px] whitespace-pre-wrap break-words"
                >
                  {reply.plannedText ?? reply.originalText}
                </div>
              </details>
            )}
        </div>
      </div>

      <div className="flex items-center gap-[8px]">
        <div className="text-[13px] text-textItemBlur">
          {t('review_reply_length', '{{length}} characters', { length })}
        </div>
        {sent && (
          <div className="text-[13px] text-textItemBlur">
            {reply.releaseURL ? (
              <a
                href={reply.releaseURL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:no-underline"
              >
                {t('review_reply_sent_at', 'Sent {{time}}', {
                  time: statsTime.format(new Date(reply.publishDate)),
                })}
              </a>
            ) : (
              t('review_reply_sent_at', 'Sent {{time}}', {
                time: statsTime.format(new Date(reply.publishDate)),
              })
            )}
          </div>
        )}
        <div className="flex-1" />
        {!saving && editing && (
          <>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="h-[32px] px-[14px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor text-[14px]"
            >
              {t('review_reply_cancel', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={busy || !draft.trim()}
              onClick={save}
              className="h-[32px] px-[14px] rounded-[8px] bg-btnPrimary text-white text-[14px] font-[600] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {t('review_reply_save', 'Save')}
            </button>
          </>
        )}
        {!saving && !editing && canEdit && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={onDismiss}
              className="h-[32px] px-[14px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor text-[14px] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {t('review_reply_dismiss', 'Dismiss')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={startEditing}
              className="h-[32px] px-[14px] rounded-[8px] border border-newTableBorder hover:bg-newBgColor text-[14px] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {t('review_edit', 'Edit')}
            </button>
            <button
              type="button"
              disabled={busy || !text.trim()}
              onClick={onSend}
              className="h-[32px] px-[14px] rounded-[8px] bg-btnPrimary text-white text-[14px] font-[600] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {t('review_reply_send', 'Send')}
            </button>
          </>
        )}
        {saving && (
          <div className="text-[13px] text-textItemBlur">
            {t('review_saving', 'Saving…')}
          </div>
        )}
      </div>
    </div>
  );
};
