'use client';

import { FC, MouseEvent, ReactNode, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskXEmbed } from '@gitroom/frontend/components/desk/ui/x.embed';
import { highlight } from '@gitroom/frontend/components/desk/write/desk.write.preview';
import { formatDayTime } from '@gitroom/frontend/components/desk/write/desk.write.schedule';

// someone else's post, as the backend's SourcePostsService returns it
export interface SourcePost {
  id: string;
  text: string;
  // a long post of which X gives only the start
  truncated: boolean;
  createdAt?: string;
  likes?: number;
  replies?: number;
  author: { name: string; handle: string; picture?: string };
  media: { type: 'image' | 'video'; url: string; alt?: string }[];
}

// "14.7K"
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

// A press doesn't move the focus: a list that selects the focused row would
// shift under the pointer before the click.
const keepFocus = (e: MouseEvent) => e.preventDefault();

// Cuts its content at a height, with Show more when there is more.
const DeskClamp: FC<{ height: number; children: ReactNode }> = ({ height, children }) => {
  const t = useT();
  const content = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(() =>
      setTall((content.current?.offsetHeight || 0) > height + 1)
    );
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, [height]);
  return (
    <div>
      <div className="overflow-hidden" style={open ? undefined : { maxHeight: height }}>
        <div ref={content}>{children}</div>
      </div>
      {tall && (
        <button
          type="button"
          aria-expanded={open}
          onMouseDown={keepFocus}
          onClick={() => setOpen(!open)}
          className="mt-[4px] text-[13px] font-[600] text-desk-accent hover:underline"
        >
          {open ? t('desk_post_show_less', 'Show less') : t('desk_post_show_more', 'Show more')}
        </button>
      )}
    </div>
  );
};

// a picture, gone when it doesn't load
const DeskPostMedia: FC<{ media: SourcePost['media'][number]; href: string }> = ({ media, href }) => {
  const t = useT();
  const [broken, setBroken] = useState(false);
  const video = media.type === 'video';
  return broken ? null : (
    <a
      href={video ? href : media.url}
      target="_blank"
      rel="noopener noreferrer"
      onMouseDown={keepFocus}
      className="relative block h-[96px] w-[128px] overflow-hidden rounded-[8px] bg-desk-subtle shadow-[0_0_0_1px_var(--desk-border)]"
    >
      <img
        src={media.url}
        alt={media.alt || (video ? t('desk_post_video', 'Video') : t('desk_post_image', 'Image'))}
        onError={() => setBroken(true)}
        className="h-full w-full object-cover"
      />
      {video && (
        <span className="absolute bottom-[4px] start-[4px] rounded-[4px] bg-desk-bg px-[4px] text-[11px] font-[700] text-desk-text">
          {t('desk_post_video', 'Video')}
        </span>
      )}
    </a>
  );
};

// Someone else's post, read without leaving the desk (SMA-104). `post` is
// undefined while it loads. Null, when it couldn't be read, shows a card with
// the link, and X's own embed in its place if that one loads.
export const PostEmbed: FC<{
  post: SourcePost | null | undefined;
  postId: string;
  url: string;
  handle: string;
}> = ({ post, postId, url, handle }) => {
  const t = useT();
  const [embedded, setEmbedded] = useState(false);
  const [noPicture, setNoPicture] = useState(false);
  const onX =
    /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\//i.test(url) && /^\d+$/.test(postId);
  const official = post === null && onX;
  const counts = [
    post?.likes !== undefined && t('desk_post_likes', '{{count}} likes', { count: compact.format(post.likes) as any }),
    post?.replies !== undefined &&
      t('desk_replies_reply_count', '{{count}} replies', { count: compact.format(post.replies) as any }),
  ].filter(Boolean);
  const link = (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onMouseDown={keepFocus}
      className="inline-flex shrink-0 items-center gap-[4px] text-[13px] font-[600] text-desk-accent hover:underline"
    >
      {t('desk_replies_thread', 'Open thread')}
      <DeskIcon name="external" size={12} />
    </a>
  );

  return (
    <div data-post-embed={post ? 'post' : post === undefined ? 'loading' : embedded ? 'official' : 'link'}>
      {!(official && embedded) && (
        <article className="flex flex-col gap-[8px] rounded-[10px] bg-desk-bg px-[12px] py-[10px] shadow-[inset_0_0_0_1px_var(--desk-border)]">
          <div className="flex items-center gap-[8px] text-[13px]">
            <DeskAvatar
              name={post?.author.name || handle}
              src={noPicture ? null : post?.author.picture}
              size={32}
              onError={() => setNoPicture(true)}
            />
            <div className="min-w-0 flex-1 leading-[18px]">
              <div className="truncate font-[700] text-desk-text">{post?.author.name || `@${handle}`}</div>
              {post && (
                <div className="break-words font-[500] text-desk-muted">
                  @{post.author.handle}
                  {post.createdAt && ` · ${formatDayTime(new Date(post.createdAt))} ET`}
                </div>
              )}
              {post === null && (
                <div className="font-[500] text-desk-muted">
                  {t('desk_post_unavailable', 'The post can’t be shown here')}
                </div>
              )}
            </div>
            {link}
          </div>
          {post === undefined && <DeskSkeleton lines={3} />}
          {!!post?.text && (
            // 6 lines
            <DeskClamp height={126}>
              <p className="whitespace-pre-wrap break-words text-[14px] leading-[21px] font-[500] text-desk-text">
                {highlight(post.text)}
                {post.truncated && '…'}
              </p>
            </DeskClamp>
          )}
          {post?.truncated && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onMouseDown={keepFocus}
              className="self-start text-[13px] font-[600] text-desk-muted hover:underline"
            >
              {t('desk_post_truncated', 'Long post, the rest is on X ↗')}
            </a>
          )}
          {!!post?.media.length && (
            <div className="flex flex-wrap gap-[8px]">
              {post.media.map((m) => (
                <DeskPostMedia key={m.url} media={m} href={url} />
              ))}
            </div>
          )}
          {!!counts.length && <p className="text-[13px] font-[500] text-desk-muted">{counts.join(' · ')}</p>}
        </article>
      )}
      {official && (
        <div className={clsx(!embedded && 'h-0 overflow-hidden')} aria-hidden={!embedded || undefined}>
          <DeskClamp height={260}>
            <DeskXEmbed postId={postId} onReady={() => setEmbedded(true)} />
          </DeskClamp>
          {embedded && <div className="mt-[4px]">{link}</div>}
        </div>
      )}
    </div>
  );
};
