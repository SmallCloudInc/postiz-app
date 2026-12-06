'use client';

import { FC } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskEmptyState } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskKbd } from '@gitroom/frontend/components/desk/ui/kbd';

export type DeskPlaceholderPage =
  | 'write'
  | 'queue'
  | 'research'
  | 'replies'
  | 'weekly'
  | 'media'
  | 'insights';

// Stand-in body for the desk pages that later tickets fill in.
export const DeskPlaceholder: FC<{ page: DeskPlaceholderPage }> = ({ page }) => {
  const t = useT();
  const copy: Record<DeskPlaceholderPage, { title: string; description: string }> = {
    write: {
      title: t('desk_nav_write', 'Write'),
      description: t('desk_write_placeholder', 'The writing-first editor lands here: single posts, threads, quotes and images.'),
    },
    queue: {
      title: t('desk_nav_queue', 'Queue'),
      description: t('desk_queue_placeholder', 'Up next and the week grid of your posting slots land here.'),
    },
    research: {
      title: t('desk_nav_research', 'Research'),
      description: t('desk_research_placeholder', 'What people in your space are talking about lands here.'),
    },
    replies: {
      title: t('desk_nav_replies', 'Replies'),
      description: t('desk_replies_placeholder', 'Mentions and replies worth answering land here.'),
    },
    weekly: {
      title: t('desk_nav_weekly', 'Weekly'),
      description: t('desk_weekly_placeholder', 'Your week plan and last week’s recap land here.'),
    },
    media: {
      title: t('desk_nav_media', 'Media'),
      description: t('desk_media_placeholder', 'Your uploaded and generated media land here.'),
    },
    insights: {
      title: t('desk_nav_insights', 'Insights'),
      description: t('desk_insights_placeholder', 'Stats for your posts and replies land here.'),
    },
  };
  const { title, description } = copy[page];
  return (
    <DeskPage title={title}>
      <DeskEmptyState
        title={t('desk_coming_soon', '{{page}} is on its way', { page: title })}
        description={description}
        action={
          <span className="inline-flex items-center gap-[8px] text-[12px] font-[600] text-desk-muted">
            {t('desk_placeholder_press', 'Press')}
            <DeskKbd keys={['mod', 'k']} />
            {t('desk_placeholder_jump', 'to jump anywhere')}
          </span>
        }
      />
    </DeskPage>
  );
};
