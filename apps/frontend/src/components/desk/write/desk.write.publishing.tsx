'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSWRConfig } from 'swr';
import EventEmitter from 'events';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  DeskToastAction,
  DeskToastPill,
  useDeskToast,
} from '@gitroom/frontend/components/desk/ui/toast';
import {
  ComposeView,
  readError,
  useComposePublishing,
  useComposeRefresh,
  useLoad,
} from '@gitroom/frontend/components/desk/write/desk.write.data';
import { firstLine } from '@gitroom/frontend/components/desk/queue/desk.queue.list';

// Same pattern as the desk toast: Write emits the post it published, the
// one renderer in the desk's layout follows it on every desk page.
const emitter = new EventEmitter();

export const useFollowPublish = () =>
  useCallback((view: ComposeView) => emitter.emit('publish', view), []);

// What Write saves before Undo opens another post in it: the text typed
// since Publish.
export const writeFlush: { current: null | (() => Promise<unknown>) } = {
  current: null,
};

// The toasts of the posts just published from Write: Queued (with Undo while
// the post is in its hold), Sending, then Posted or Failed.
export const DeskPublishToasts: FC = () => {
  const [posts, setPosts] = useState<ComposeView[]>([]);
  useEffect(() => {
    const onPublish = (view: ComposeView) =>
      setPosts((all) => [...all.filter((p) => p.postId !== view.postId), view]);
    emitter.on('publish', onPublish);
    return () => {
      emitter.off('publish', onPublish);
    };
  }, []);
  const close = useCallback(
    (postId: string) => setPosts((all) => all.filter((p) => p.postId !== postId)),
    []
  );
  return (
    <>
      {posts.map((post) => (
        <DeskPublishToast key={post.postId} post={post} onClose={close} />
      ))}
    </>
  );
};

const DeskPublishToast: FC<{
  post: ComposeView;
  onClose: (postId: string) => void;
}> = ({ post, onClose }) => {
  const t = useT();
  const router = useRouter();
  const fetch = useFetch();
  const toast = useDeskToast();
  const refresh = useComposeRefresh();
  const load = useLoad();
  const { mutate } = useSWRConfig();
  const { data } = useComposePublishing();
  const [undoing, setUndoing] = useState(false);
  const { postId } = post;
  const live = data?.posts.find((p) => p.postId === postId);
  // until the first read that has it, it is what Publish just made it
  const status = live?.status || 'queued';
  const seen = useRef(false);

  useEffect(() => {
    if (live) {
      seen.current = true;
    } else if (seen.current && data && !undoing) {
      // unscheduled or deleted somewhere else
      onClose(postId);
    }
  }, [live, data, undoing]);

  useEffect(() => {
    if (status !== 'posted') {
      return;
    }
    const timer = setTimeout(() => onClose(postId), 10000);
    return () => clearTimeout(timer);
  }, [status]);

  const undo = useCallback(async () => {
    setUndoing(true);
    try {
      const res = await fetch(`/compose/${encodeURIComponent(postId)}/undo`, { method: 'POST' });
      if (!res.ok) {
        toast.warning(await readError(res));
        await refresh();
        setUndoing(false);
        return;
      }
    } catch (e) {
      toast.warning((e as Error).message);
      setUndoing(false);
      return;
    }
    onClose(postId);
    const open = () => router.push(`/write?draft=${encodeURIComponent(postId)}`);
    try {
      await refresh();
      // refresh skips a list no page shows now, and Write looks the post up
      // in the drafts as soon as it opens
      await mutate('/compose/drafts', load('/compose/drafts'), { revalidate: false });
      // last, so nothing typed meanwhile is lost
      await writeFlush.current?.();
      open();
      toast.success(t('desk_publish_undone', 'Not posted, back in drafts'));
    } catch (e) {
      // what he is writing now couldn't be saved, so it stays open
      toast.success(t('desk_publish_undone', 'Not posted, back in drafts'), {
        label: t('desk_write_open', 'Open'),
        run: open,
      });
    }
  }, [postId, fetch, toast, refresh, load, mutate, router]);

  const viewInQueue: DeskToastAction = {
    label: t('desk_publish_view_queue', 'View in Queue'),
    run: () => router.push('/queue'),
  };
  const link = live?.releaseURL;
  return (
    <DeskToastPill
      tone={status === 'posted' ? 'success' : status === 'failed' ? 'danger' : 'progress'}
      text={
        status === 'posted'
          ? t('desk_publish_posted', 'Posted')
          : status === 'failed'
          ? live?.error
            ? t('desk_publish_failed_reason', 'Failed: {{message}}', { message: live.error })
            : t('desk_publish_failed', 'Failed to post')
          : status === 'sending'
          ? t('desk_publish_sending', 'Sending…')
          : t('desk_publish_queued', 'Queued')
      }
      detail={firstLine(post, t('desk_write_image_post', 'Image post'))}
      actions={[
        ...(status === 'queued' && (!live || live.undo)
          ? [{ label: t('desk_queue_undo', 'Undo'), run: undo, disabled: undoing }]
          : []),
        ...(status !== 'posted'
          ? [viewInQueue]
          : link
          ? [{ label: t('desk_write_view_on_x', 'View on X'), href: link }]
          : []),
      ]}
      onClose={() => onClose(postId)}
    />
  );
};
