'use client';

import { FC, ReactNode, useEffect, useRef } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskReplyBox } from '@gitroom/frontend/components/desk/replies/desk.reply.box';
import {
  replyHref,
  useReplyComposer,
  useReplyHandle,
} from '@gitroom/frontend/components/desk/replies/desk.reply.composer';
import { isOpenReply, ReplyItem } from '@gitroom/frontend/components/desk/replies/desk.reply.item';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskKbd } from '@gitroom/frontend/components/desk/ui/kbd';
import { quotedPostId } from '@gitroom/frontend/components/desk/write/desk.write.composer';
import {
  ResearchItem,
  useComposeDrafts,
  useComposeQueue,
  useReleaseLink,
} from '@gitroom/frontend/components/desk/write/desk.write.data';
import {
  formatDayTime,
  fromET,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';

// Write shows the item beside an empty editor. Quote it also fills in the
// quote link, which is Write's default for ?research=.
export const quoteHref = (item: ResearchItem) => `/write?research=${encodeURIComponent(item.id)}`;
export const writeHref = (item: ResearchItem) => `${quoteHref(item)}&quote=0`;

// Reply is for an idea whose source is an X post: its link and its post id
// name the same one, as POST /replies/:id/send checks
export const canReply = (item: ResearchItem) =>
  item.status === 'new' && !!item.sourcePostId && quotedPostId(item.sourceUrl || '') === item.sourcePostId;

// "14.7K"
const compactNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const compact = (value: number) => compactNumber.format(value);

// "build_log" as "Build log"
const typeLabel = (type: string) => {
  const words = type.replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// a slot with no offset is an ET time, as in plan-day
const slotLabel = (slot: string) => {
  const wall = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::[\d.]+)?$/.exec(slot);
  const at = wall ? fromET(+wall[1], +wall[2], +wall[3], +wall[4], +wall[5]) : new Date(slot);
  return isNaN(at.getTime()) ? '' : `${formatDayTime(at)} ET`;
};

// where the idea comes from: X, or the site's name
const sourceLabel = (url?: string) => {
  const host = /^https?:\/\/(?:www\.|mobile\.)?([^/:?#]+)/i.exec(url || '')?.[1]?.toLowerCase() || '';
  return host === 'x.com' || host === 'twitter.com' ? 'X' : host;
};

const textAction = 'inline-flex items-center gap-[6px] text-[13px] font-[600] text-desk-muted hover:text-desk-text disabled:opacity-45';
const mainAction = 'inline-flex items-center gap-[6px] text-[13px] font-[700] text-desk-accent hover:underline';

// One idea (Paper "Research"): the topic and its source, the numbers, why it
// fits him, and the actions. A used or dismissed one is only its topic.
export const DeskResearchCard: FC<{
  item: ResearchItem;
  selected: boolean;
  // he moved to it (j, k, a click), so it takes the focus
  focused: boolean;
  busy: boolean;
  // his reply to the source post, once there is one (from GET /replies);
  // undefined while that loads
  reply?: ReplyItem | null;
  onSelect: () => void;
  onReply: () => void;
  onDismiss: () => void;
  onRestore: () => void;
  // the reply box, while it is open on this idea
  children?: ReactNode;
}> = ({ item, selected, focused, busy, reply, onSelect, onReply, onDismiss, onRestore, children }) => {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focused && ref.current && !ref.current.contains(document.activeElement)) {
      ref.current.focus({ preventScroll: true });
      ref.current.scrollIntoView({ block: 'nearest' });
    }
  }, [focused]);

  const isNew = item.status === 'new';
  const metrics = Object.entries(item.metrics || {}).filter(([, value]) => value > 0);
  const suggested = [
    item.suggestedType ? typeLabel(item.suggestedType) : '',
    item.suggestedSlot ? slotLabel(item.suggestedSlot) : '',
  ].filter(Boolean);

  return (
    <div
      ref={ref}
      role="listitem"
      tabIndex={-1}
      data-research-item={item.id}
      aria-label={item.topic}
      aria-current={selected || undefined}
      aria-busy={busy || undefined}
      onClick={onSelect}
      className={clsx(
        '-mx-[16px] px-[16px] flex flex-col border-b border-desk-border transition-opacity',
        isNew ? 'py-[20px] gap-[8px]' : 'py-[12px] gap-[4px]',
        selected && 'bg-desk-surface',
        busy && 'opacity-60'
      )}
    >
      <div className="flex flex-wrap items-center gap-x-[8px] gap-y-[4px] text-[13px] font-[600] text-desk-muted">
        <span className="break-words min-w-0">
          {[
            sourceLabel(item.sourceUrl),
            `@${item.authorHandle}`,
            typeof item.authorFollowers === 'number'
              ? t('desk_write_followers', '{{followers}} followers', { followers: compact(item.authorFollowers) })
              : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {isNew && typeof item.medianMultiple === 'number' && (
          <DeskBadge tone="accent">
            {t('desk_research_median', '{{multiple}}× their median', { multiple: item.medianMultiple })}
          </DeskBadge>
        )}
      </div>
      <h3
        className={clsx(
          'break-words text-desk-text',
          isNew ? 'text-[17px] leading-[24px] font-[700]' : 'text-[14px] leading-[20px] font-[600]'
        )}
      >
        {item.topic}
      </h3>

      {isNew && (
        <>
          {!!metrics.length && (
            <p className="text-[13px] leading-[19px] font-[500] text-desk-muted">
              {metrics.map(([name, value]) => `${compact(value)} ${name}`).join(' · ')}
            </p>
          )}
          <dl className="flex flex-col gap-[6px] py-[2px]">
            <DeskResearchFact label={t('desk_research_why', 'Why it fits')}>{item.whyFits}</DeskResearchFact>
            <DeskResearchFact label={t('desk_research_material', 'Your material')}>{item.material}</DeskResearchFact>
            <DeskResearchFact label={t('desk_research_format', 'Format')}>{item.formatShape}</DeskResearchFact>
            <DeskResearchFact label={t('desk_research_suggested', 'Suggested')}>{suggested.join(' · ')}</DeskResearchFact>
          </dl>
        </>
      )}

      <div className="flex flex-wrap items-center gap-x-[16px] gap-y-[8px]">
        {isNew && (
          <>
            <Link href={writeHref(item)} className={mainAction}>
              {t('desk_research_write', 'Write about it')}
              {selected && <DeskResearchKey letter="w" />}
            </Link>
            <Link href={quoteHref(item)} className={textAction}>
              {t('desk_research_quote', 'Quote it')}
              {selected && <DeskResearchKey letter="q" />}
            </Link>
            {canReply(item) && (
              <button type="button" disabled={busy} onClick={onReply} className={textAction}>
                {t('desk_research_reply', 'Reply')}
                {selected && <DeskResearchKey letter="r" />}
              </button>
            )}
            <button type="button" disabled={busy} onClick={onDismiss} className={textAction}>
              {t('desk_research_dismiss', 'Dismiss')}
              {selected && <DeskResearchKey letter="x" />}
            </button>
          </>
        )}
        {item.status === 'used' &&
          (reply ? (
            <DeskResearchReplied item={reply} />
          ) : (
            reply === null && <DeskResearchPost postId={item.usedPostId} />
          ))}
        {item.status === 'dismissed' && (
          <button type="button" disabled={busy} onClick={onRestore} className={textAction}>
            {t('desk_research_restore', 'Restore')}
          </button>
        )}
        {!!item.sourceUrl && (
          <a href={item.sourceUrl} target="_blank" rel="noreferrer" className={textAction}>
            {t('desk_research_source', 'Open source ↗')}
          </a>
        )}
      </div>
      {children}
    </div>
  );
};

// The reply box on an idea: the post he answers, then the same box as Replies.
export const DeskResearchReply: FC<{
  item: ResearchItem;
  // the post's own text. Research stores none, so the topic stands in until
  // SMA-104's lookup is passed here.
  snippet?: string;
  composer: ReturnType<typeof useReplyComposer>;
  onClose: () => void;
}> = ({ item, snippet, composer, onClose }) => {
  const t = useT();
  const handle = useReplyHandle();
  const { texts, setText, busy, boxRef, check } = composer;
  useEffect(() => {
    boxRef.current?.focus();
    boxRef.current?.scrollIntoView({ block: 'nearest' });
  }, [boxRef]);

  return (
    <div className="mt-[8px] flex gap-[12px]">
      <DeskAvatar name={item.authorHandle || ''} size={32} />
      <div className="flex-1 min-w-0 flex flex-col gap-[6px]">
        <div className="flex flex-wrap items-center gap-x-[6px] text-[13px]">
          <span className="font-[500] text-desk-muted">{t('desk_research_replying_to', 'Replying to')}</span>
          <span className="font-[700] text-desk-text">@{item.authorHandle}</span>
          <a
            href={item.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ms-auto inline-flex items-center gap-[4px] font-[600] text-desk-accent hover:underline"
          >
            {t('desk_research_reply_open', 'Open post')}
            <DeskIcon name="external" size={12} />
          </a>
        </div>
        <p className="line-clamp-3 break-words text-[14px] leading-[21px] font-[500] text-desk-text">
          {snippet || item.topic}
        </p>
        <DeskReplyBox
          author={item.authorHandle}
          text={texts[item.id] || ''}
          busy={busy}
          handle={handle}
          boxRef={boxRef}
          onText={(text) => setText(item.id, text)}
          onSend={() => check(item, 'now')}
          onLater={() => check(item, 'later')}
          onLeave={onClose}
          leaveLabel={t('desk_cancel', 'Cancel')}
        />
      </div>
    </div>
  );
};

// A used idea he answered: where the reply is, and its place on Replies.
const DeskResearchReplied: FC<{ item: ReplyItem }> = ({ item }) => {
  const t = useT();
  const { reply } = item;
  const scheduled = reply?.state === 'QUEUE' && new Date(reply.publishDate).getTime() > Date.now();
  return (
    <>
      {isOpenReply(item) ? (
        <DeskBadge tone="danger">{t('desk_research_reply_failed', 'Reply not confirmed')}</DeskBadge>
      ) : reply?.state === 'PUBLISHED' ? (
        <DeskBadge tone="success">{t('desk_research_replied', 'Replied')}</DeskBadge>
      ) : (
        <DeskBadge tone="accent">
          {scheduled
            ? t('desk_research_reply_scheduled', 'Reply scheduled · {{time}} ET', {
                time: formatDayTime(new Date(reply.publishDate)),
              })
            : t('desk_research_reply_sending', 'Sending reply…')}
        </DeskBadge>
      )}
      <Link href={replyHref(item)} className={mainAction}>
        {t('desk_research_reply_view', 'View in Replies')}
      </Link>
    </>
  );
};

// an action's key, not shown on phones
const DeskResearchKey: FC<{ letter: string }> = ({ letter }) => (
  <span className="hidden md:inline-flex">
    <DeskKbd keys={[letter]} />
  </span>
);

const DeskResearchFact: FC<{ label: string; children: ReactNode }> = ({ label, children }) =>
  children ? (
    <div className="flex gap-[12px] text-[14px] leading-[20px]">
      <dt className="w-[92px] shrink-0 text-[13px] font-[600] text-desk-muted">{label}</dt>
      <dd className="flex-1 min-w-0 break-words font-[500] text-desk-text">{children}</dd>
    </div>
  ) : null;

// The post a used idea became: on X once published, in Write while it is a
// draft or queued. A post without either may still be publishing, so the idea
// can't be put back to new from here.
const DeskResearchPost: FC<{ postId: string | null }> = ({ postId }) => {
  const t = useT();
  const drafts = useComposeDrafts();
  const queue = useComposeQueue();
  const release = useReleaseLink(postId);
  const isDraft = !!drafts.data?.posts.some((p) => p.postId === postId);
  const isQueued = !!queue.data?.posts.some((p) => p.postId === postId);

  if (release.data?.releaseURL) {
    return (
      <a href={release.data.releaseURL} target="_blank" rel="noreferrer" className={mainAction}>
        {t('desk_research_open_post', 'Open the post ↗')}
      </a>
    );
  }
  if (postId && (isDraft || isQueued)) {
    return (
      <Link href={`/write?draft=${encodeURIComponent(postId)}`} className={mainAction}>
        {isDraft ? t('desk_research_open_draft', 'Open the draft') : t('desk_research_open_queued', 'Open the queued post')}
      </Link>
    );
  }
  const failed = drafts.error || queue.error || release.error;
  if (postId && !failed && !(drafts.data && queue.data && release.data)) {
    return null;
  }
  return (
    <span className="text-[13px] font-[500] text-desk-muted">
      {!postId
        ? t('desk_research_post_outside', 'Used outside Postiz')
        : failed
        ? t('desk_research_post_error', 'Couldn’t load its post')
        : t('desk_research_post_no_link', 'Its post is still publishing, failed or was deleted')}
    </span>
  );
};
