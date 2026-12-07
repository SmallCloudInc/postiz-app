'use client';

import { FC, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import {
  IdeaDetail,
  IdeaOutput,
  IdeaTemplate,
  useIdeaChange,
} from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';

// the templates in picker order, as IDEA_TEMPLATES in dtos/ideas/ideas.dto.ts
export const useIdeaTemplates = () => {
  const t = useT();
  return useMemo((): { id: IdeaTemplate; output: IdeaOutput; name: string; shape: string; kind: string }[] => {
    const single = t('desk_template_single', 'Single');
    return [
      { id: 'build_log', output: 'single', kind: single, name: t('desk_template_build_log', 'Build log'), shape: t('desk_template_build_log_shape', 'What I shipped, one number, what I learned.') },
      { id: 'numbered_setup', output: 'single', kind: single, name: t('desk_template_numbered', 'Numbered setup'), shape: t('desk_template_numbered_shape', 'Result first, three steps, one gotcha.') },
      { id: 'before_after', output: 'single', kind: single, name: t('desk_template_before', 'Before and after'), shape: t('desk_template_before_shape', 'Two screenshots and the one change between them.') },
      { id: 'hot_take', output: 'single', kind: single, name: t('desk_template_take', 'Hot take with proof'), shape: t('desk_template_take_shape', 'A plain opinion, then the receipt from my own setup.') },
      { id: 'lessons_list', output: 'single', kind: single, name: t('desk_template_lessons', 'Lessons list'), shape: t('desk_template_lessons_shape', 'Three to five things I’d tell myself, each with a detail.') },
      { id: 'hook_article', output: 'single', kind: t('desk_template_outline', 'Post + outline'), name: t('desk_template_article', 'Hook and article'), shape: t('desk_template_article_shape', 'A short post that sets up a long article.') },
      { id: 'series', output: 'series', kind: t('desk_template_series_kind', 'Series'), name: t('desk_template_series', 'Multi-day series'), shape: t('desk_template_series_shape', 'One story in 3 to 5 posts, one a day.') },
      { id: 'thread', output: 'thread', kind: t('desk_template_thread', 'Thread'), name: t('desk_template_thread', 'Thread'), shape: t('desk_template_thread_shape', 'One story in 3 to 6 connected posts.') },
    ];
  }, [t]);
};

// Choose a template (Paper "Ideas / Template picker"), then ask Grok Bot
export const DeskIdeaTemplates: FC<{
  idea: IdeaDetail;
  // the template selected when it opens; null when it's closed
  open: IdeaTemplate | null;
  onClose: () => void;
  onAsked: (output: IdeaOutput) => void;
  // saves what he just typed, so Grok Bot reads it
  beforeAsk?: () => Promise<void>;
}> = ({ idea, open, onClose, onAsked, beforeAsk }) => {
  const t = useT();
  const change = useIdeaChange();
  const templates = useIdeaTemplates();
  const [picked, setPicked] = useState<IdeaTemplate>('build_log');
  const [direction, setDirection] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setPicked(open);
      setDirection('');
    }
  }, [open]);
  const { output } = templates.find((template) => template.id === picked)!;
  const notes = idea.notes.filter((note) => note.included).length;

  const ask = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    await beforeAsk?.();
    const asked = await change('POST', `/${idea.id}/variations-request`, { template: picked, direction });
    setBusy(false);
    if (asked) {
      onClose();
      onAsked(output);
    }
  };

  return (
    <DeskDialog
      open={!!open}
      onClose={onClose}
      width={880}
      title={t('desk_template_title', 'Choose a template')}
      description={t('desk_template_hint', 'The shape of the post. You write the final words.')}
      footer={
        <div className="flex-1 flex flex-wrap items-center gap-[8px]">
          <span className="flex-1 text-[13px] font-[600] text-desk-muted">
            {notes
              ? t('desk_template_uses', 'Uses {{count}} ticked notes and your voice guide', { count: notes })
              : t('desk_template_uses_idea', 'Uses your idea and your voice guide. Notes make it better.')}
          </span>
          <DeskButton onClick={onClose}>{t('desk_cancel', 'Cancel')}</DeskButton>
          <DeskButton variant="primary" loading={busy} onClick={ask}>
            {output === 'single'
              ? t('desk_template_get_single', 'Get 4 variations')
              : output === 'series'
              ? t('desk_template_get_series', 'Get a series')
              : t('desk_template_get_thread', 'Get 3 versions')}
          </DeskButton>
        </div>
      }
    >
      <div className="flex flex-col gap-[20px]">
        <div role="radiogroup" aria-label={t('desk_template_title', 'Choose a template')} className="max-h-[50vh] overflow-y-auto -m-[4px] p-[4px] grid gap-[12px] sm:grid-cols-2">
          {templates.map((template) => (
            <label
              key={template.id}
              className={clsx(
                'px-[16px] py-[14px] flex flex-col gap-[4px] rounded-[10px] cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-desk-accent has-[:focus-visible]:ring-offset-2',
                template.id === picked
                  ? 'bg-desk-accent-soft shadow-[inset_0_0_0_1.5px_var(--desk-accent)]'
                  : 'shadow-[inset_0_0_0_1px_var(--desk-border)] hover:bg-desk-surface'
              )}
            >
              <input
                type="radio"
                name="idea-template"
                value={template.id}
                checked={template.id === picked}
                onChange={() => setPicked(template.id)}
                className="sr-only"
              />
              <span className="min-h-[22px] flex items-center gap-[8px] text-[14px] font-[700] text-desk-text">
                {template.name}
                {template.id === 'build_log' && (
                  <DeskBadge tone="accent">{t('desk_template_suggested', 'Suggested')}</DeskBadge>
                )}
                <span className="ms-auto text-[12px] font-[600] text-desk-muted">{template.kind}</span>
              </span>
              <span className="text-[13px] leading-[19px] font-[500] text-desk-muted">{template.shape}</span>
            </label>
          ))}
        </div>
        <DeskInput
          label={t('desk_template_direction', 'Anything to steer it? (optional)')}
          placeholder={t('desk_template_direction_example', 'e.g. lead with the webhook that failed')}
          maxLength={500}
          value={direction}
          onChange={(e) => setDirection(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              ask();
            }
          }}
        />
      </div>
    </DeskDialog>
  );
};
