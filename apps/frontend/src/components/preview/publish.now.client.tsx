'use client';

import { FC, useCallback, useState } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/navigation';
import { Button } from '@gitroom/react/form/button';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { areYouSure } from '@gitroom/frontend/components/layout/new-modal';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { fromUtc } from '@gitroom/frontend/components/layout/set.timezone';

interface PublishNowDetails {
  id: string;
  state: 'QUEUE' | 'PUBLISHED' | 'ERROR' | 'DRAFT';
  publishDate: string;
  canPublish: boolean;
  draftIn?: string;
}

// Only a signed-in member of the post's organization gets an answer: the
// endpoint is org scoped, so anonymous visitors and other orgs get no button.
const usePublishNow = (id: string, signedIn: boolean) => {
  const fetch = useFetch();
  const load = useCallback(async (): Promise<PublishNowDetails | null> => {
    const response = await fetch(`/posts/${id}/now`);
    if (!response.ok) {
      return null;
    }
    return response.json();
  }, [id]);
  return useSWR(signedIn ? `publish-now-${id}` : null, load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  });
};

export const PublishNowClient: FC<{
  id: string;
  channelName: string;
  channelProfile: string;
  postType?: string;
  summary: string;
}> = ({ id, channelName, channelProfile, postType, summary }) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const router = useRouter();
  const user = useUser();
  const { data, mutate } = usePublishNow(id, !!user?.orgId);
  const [loading, setLoading] = useState(false);

  const publish = useCallback(async () => {
    if (!data) {
      return;
    }

    const confirmed = await areYouSure({
      title: data.draftIn
        ? t('publish_now_save_draft_title', 'Save a draft on {{name}}?', {
            name: data.draftIn,
          })
        : t('publish_now_title', 'Publish this post now?'),
      description: (
        <div className="flex flex-col gap-[8px] text-start">
          <div>
            {t('publish_now_channel', 'Channel')}:{' '}
            <strong>
              {channelName} (@{channelProfile})
            </strong>
          </div>
          <div>
            {t('publish_now_type', 'Type')}:{' '}
            <strong>
              {postType === 'article'
                ? t('publish_now_article', 'Article')
                : t('publish_now_post', 'Post')}
            </strong>
          </div>
          {data.state === 'QUEUE' && (
            <div>
              {t('publish_now_scheduled_for', 'Scheduled for')}:{' '}
              <strong>
                {fromUtc(data.publishDate).format('MMMM D, YYYY h:mm A')}
              </strong>
            </div>
          )}
          <div className="text-textItemBlur break-words">{summary}</div>
          <div>
            {data.draftIn
              ? t(
                  'publish_now_saves_draft_on_platform',
                  'This only saves a draft on {{name}}. It will not go live there.',
                  { name: data.draftIn }
                )
              : t(
                  'publish_now_goes_live',
                  'It is posted right away and goes live on the channel.'
                )}
          </div>
        </div>
      ) as any,
      approveLabel: data.draftIn
        ? t('publish_now_yes_save_draft', 'Yes, save draft')
        : t('publish_now_yes_publish', 'Yes, publish it'),
      cancelLabel: t('no_cancel', 'No, cancel!'),
    });

    if (!confirmed) {
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/posts/${id}/now`, { method: 'POST' });
      if (!response.ok) {
        const { message } = await response.json().catch(() => ({}));
        toaster.show(
          message ||
            t('publish_now_failed', 'Could not publish this post, try again.'),
          'warning'
        );
        return;
      }

      toaster.show(
        data.draftIn
          ? t('publish_now_saving_draft', 'Saving the draft on {{name}}', {
              name: data.draftIn,
            })
          : t('publish_now_publishing', 'Publishing the post'),
        'success'
      );
    } finally {
      setLoading(false);
      await mutate();
      router.refresh();
    }
  }, [data, id, channelName, channelProfile, postType, summary]);

  if (!data?.canPublish) {
    return null;
  }

  return (
    <Button onClick={publish} loading={loading}>
      {data.state === 'ERROR'
        ? t('publish_now_retry', 'Retry')
        : data.draftIn
        ? t('publish_now_save_draft', 'Save draft on {{name}}', {
            name: data.draftIn,
          })
        : t('publish_now_publish', 'Publish')}
    </Button>
  );
};
