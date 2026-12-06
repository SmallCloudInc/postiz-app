'use client';

import { FC, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { useDeskChannelId } from '@gitroom/frontend/components/desk/desk.rail';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskEmptyState, DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskTabs } from '@gitroom/frontend/components/desk/ui/tabs';
import { DeskIdeaTemplates, useIdeaTemplates } from '@gitroom/frontend/components/desk/ideas/desk.idea.templates';
import { DeskIdeaWaiting } from '@gitroom/frontend/components/desk/ideas/desk.idea.waiting';
import {
  IdeaDetail,
  IdeaOutput,
  IdeaTemplate,
  IdeaVariation,
  isWaiting,
  latestVariations,
  useIdea,
  useIdeaChange,
} from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';

const letter = (position: number) => String.fromCharCode(65 + position);

// /ideas/<id>/variations?view= (SMA-112, SMA-114): Grok Bot's starting points
// for a post, the newest ones of each kind (Paper "Ideas / Variations").
export const DeskIdeaVariations: FC<{ id: string }> = ({ id }) => {
  const t = useT();
  const { data, error, mutate } = useIdea(id);
  if (data) {
    return <VariationsPage idea={data} reload={() => mutate()} />;
  }
  return (
    <DeskPage crumb title={t('desk_idea_variations', 'Variations')}>
      {error ? (
        <p role="alert" className="px-[12px] py-[8px] rounded-[8px] bg-desk-danger-soft text-desk-danger text-[13px] font-[600]">
          {t('desk_idea_error', 'Couldn’t load this idea: {{message}}', { message: error.message })}
        </p>
      ) : (
        <DeskSkeleton lines={6} />
      )}
    </DeskPage>
  );
};

const VariationsPage: FC<{ idea: IdeaDetail; reload: () => Promise<unknown> }> = ({ idea, reload }) => {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const change = useIdeaChange();
  const templates = useIdeaTemplates();
  const [picking, setPicking] = useState<IdeaTemplate | null>(null);
  const [busy, setBusy] = useState(false);

  const request = idea.variationsRequest;
  const waiting = isWaiting(request);
  const asked = templates.find((template) => template.id === request?.template);
  // the view in the URL, else the kind he asked for last
  const param = params.get('view');
  const view: IdeaOutput =
    param === 'single' || param === 'series' || param === 'thread' ? param : asked?.output || 'single';
  const show = (next: IdeaOutput) => router.replace(`/ideas/${idea.id}/variations?view=${next}`, { scroll: false });

  const variations = latestVariations(idea, view);
  const template = templates.find((item) => item.id === variations[0]?.template);
  // what "Get more" and an empty view ask for
  const again: IdeaTemplate = template?.id || (view === 'single' ? 'build_log' : view);

  const act = async (method: 'POST' | 'DELETE', body?: object) => {
    setBusy(true);
    await change(method, `/${idea.id}/variations-request`, body);
    await reload();
    setBusy(false);
  };

  return (
    <DeskPage
      crumb
      width={960}
      title={
        <Link href={`/ideas/${idea.id}`} className="inline-flex items-center gap-[6px] text-desk-muted hover:text-desk-text">
          <DeskIcon name="left" />
          <span className="truncate">{idea.title}</span>
        </Link>
      }
      actions={
        !waiting && (
          <>
            <DeskButton onClick={() => setPicking(again)}>
              {variations.length
                ? t('desk_idea_change_template', 'Change template')
                : t('desk_template_title', 'Choose a template')}
            </DeskButton>
            {!!variations.length && (
              <DeskButton
                className="hidden sm:inline-flex"
                loading={busy}
                onClick={() => act('POST', { template: again })}
              >
                {view === 'single'
                  ? t('desk_idea_more_single', 'Get 4 more')
                  : view === 'series'
                  ? t('desk_idea_more_series', 'Get another')
                  : t('desk_idea_more_thread', 'Get 3 more')}
              </DeskButton>
            )}
          </>
        )
      }
    >
      <div className="flex flex-col gap-[20px]">
        <div className="flex flex-wrap items-end gap-[16px]">
          <div className="flex-1 min-w-[240px] flex flex-col gap-[4px]">
            <h1 className="text-[28px] leading-[34px] font-[700] tracking-[-0.02em] text-desk-text">
              {template?.name || t('desk_idea_variations', 'Variations')}
            </h1>
            <p className="text-[14px] leading-[20px] font-[500] text-desk-muted">
              {view === 'series'
                ? t('desk_idea_series_hint', 'One post a day. Each one stands on its own.')
                : view === 'thread'
                ? t('desk_idea_thread_hint', 'A thread goes out together, in one slot.')
                : t('desk_idea_single_hint', 'Starting points from Grok Bot. You write the final words.')}
            </p>
          </div>
          <DeskTabs<IdeaOutput>
            variant="segmented"
            className="whitespace-nowrap"
            label={t('desk_idea_variations', 'Variations')}
            value={view}
            onChange={show}
            items={[
              { value: 'single', label: t('desk_idea_view_single', 'Single posts') },
              { value: 'series', label: t('desk_template_series_kind', 'Series') },
              { value: 'thread', label: t('desk_template_thread', 'Thread') },
            ]}
          />
        </div>

        {waiting && (
          <DeskIdeaWaiting
            request={request!}
            title={t('desk_idea_writing', 'Grok Bot is writing: {{template}}', { template: asked?.name || '' })}
            busy={busy}
            onCancel={() => act('DELETE')}
            onRetry={() => act('POST', { template: request!.template, direction: request!.direction || '' })}
          />
        )}
        {request?.status === 'done' && !!request.message && (
          <p role="status" className="px-[12px] py-[10px] rounded-[10px] bg-desk-warning-soft text-[13px] leading-[19px] font-[600] text-desk-warning">
            {t('desk_idea_bot_says', 'Grok Bot: {{message}}', { message: request.message })}
          </p>
        )}

        {!variations.length ? (
          waiting && asked?.output === view ? (
            <DeskSkeleton lines={8} />
          ) : (
            <DeskEmptyState
              title={t('desk_idea_none_yet', 'Nothing here yet')}
              description={t('desk_idea_none_hint', 'Choose a template and Grok Bot sends starting points to rewrite.')}
            />
          )
        ) : view === 'series' ? (
          <SeriesView variations={variations} />
        ) : view === 'thread' ? (
          <ThreadView key={variations[0].requestId} variations={variations} />
        ) : (
          <div className="grid gap-[16px] md:grid-cols-2">
            {variations.map((variation) => (
              <SingleCard key={variation.id} variation={variation} />
            ))}
          </div>
        )}
      </div>
      <DeskIdeaTemplates
        idea={idea}
        open={picking}
        onClose={() => setPicking(null)}
        onAsked={(output) => {
          show(output);
          reload();
        }}
      />
    </DeskPage>
  );
};

const Letter: FC<{ position: number; selected?: boolean }> = ({ position, selected }) => (
  <span
    className={clsx(
      'w-[22px] h-[22px] shrink-0 inline-flex items-center justify-center rounded-[6px] text-[12px] font-[700] text-desk-text',
      selected ? 'bg-desk-bg' : 'bg-desk-subtle'
    )}
  >
    {letter(position)}
  </span>
);

const SingleCard: FC<{ variation: IdeaVariation }> = ({ variation }) => {
  const t = useT();
  return (
    <article
      aria-label={variation.angle}
      data-variation={variation.id}
      className="px-[20px] pt-[18px] pb-[16px] flex flex-col gap-[14px] rounded-[12px] shadow-[0_0_0_1px_var(--desk-border)]"
    >
      <h2 className="flex items-center gap-[8px] text-[13px] font-[700] text-desk-text">
        <Letter position={variation.position} />
        {variation.angle}
      </h2>
      <p className="flex-1 text-[15px] leading-[23px] font-[500] text-desk-text whitespace-pre-wrap break-words">
        {variation.parts[0]}
      </p>
      {!!variation.outline && (
        <details className="text-[13px] leading-[20px] font-[500] text-desk-muted">
          <summary className="cursor-pointer font-[600]">{t('desk_idea_outline', 'Article outline')}</summary>
          <p className="pt-[6px] whitespace-pre-wrap break-words">{variation.outline}</p>
        </details>
      )}
      <div className="pt-[14px] flex flex-wrap items-center gap-[8px] border-t border-desk-border text-[12px] font-[600] text-desk-muted">
        {t('desk_idea_characters', '{{count}} characters', { count: variation.parts[0].length })}
        {!!variation.caution && <DeskBadge tone="warning">{variation.caution}</DeskBadge>}
      </div>
    </article>
  );
};

const SeriesView: FC<{ variations: IdeaVariation[] }> = ({ variations }) => {
  const t = useT();
  return (
    <ol className="rounded-[12px] shadow-[0_0_0_1px_var(--desk-border)] divide-y divide-desk-border">
      {variations.map((variation) => (
        <li key={variation.id} data-variation={variation.id} className="px-[20px] py-[18px] flex items-center gap-[20px]">
          <span className="w-[56px] shrink-0 text-[16px] font-[700] text-desk-text">
            {t('desk_idea_day', 'Day {{day}}', { day: variation.position + 1 })}
          </span>
          <div className="flex-1 min-w-0 flex flex-col gap-[6px]">
            <h2 className="min-h-[22px] flex flex-wrap items-center gap-[8px] text-[13px] font-[700] text-desk-muted">
              {variation.angle}
              {!!variation.caution && <DeskBadge tone="warning">{variation.caution}</DeskBadge>}
            </h2>
            <p className="text-[15px] leading-[23px] font-[500] text-desk-text whitespace-pre-wrap break-words">
              {variation.parts[0]}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
};

const ThreadView: FC<{ variations: IdeaVariation[] }> = ({ variations }) => {
  const t = useT();
  const { data: channelId } = useDeskChannelId();
  const { data: integrations } = useIntegrationList();
  const channel = (integrations || []).find((i: { id: string }) => i.id === channelId);
  const [selected, setSelected] = useState(variations[0].id);
  const thread = variations.find((variation) => variation.id === selected) || variations[0];
  return (
    <div className="flex flex-col md:flex-row items-start gap-[20px]">
      <div className="w-full md:w-[280px] shrink-0 flex flex-col gap-[12px]">
        {variations.map((variation) => {
          const current = variation.id === thread.id;
          return (
            <button
              key={variation.id}
              type="button"
              aria-pressed={current}
              onClick={() => setSelected(variation.id)}
              className={clsx(
                'p-[14px] flex flex-col gap-[8px] rounded-[10px] text-start',
                current
                  ? 'bg-desk-accent-soft shadow-[inset_0_0_0_1.5px_var(--desk-accent)]'
                  : 'shadow-[inset_0_0_0_1px_var(--desk-border)] hover:bg-desk-surface'
              )}
            >
              <span className="flex items-center gap-[8px] text-[13px] font-[700] text-desk-text">
                <Letter position={variation.position} selected={current} />
                {variation.angle}
              </span>
              <span className="text-[13px] leading-[19px] font-[500] text-desk-muted line-clamp-2 break-words">
                {variation.parts[0]}
              </span>
              <span className="text-[12px] font-[600] text-desk-muted">
                {t('desk_idea_posts', '{{count}} posts', { count: variation.parts.length })}
              </span>
            </button>
          );
        })}
      </div>
      <article
        aria-label={thread.angle}
        data-variation={thread.id}
        className="flex-1 min-w-0 w-full px-[20px] pt-[20px] pb-[4px] rounded-[12px] shadow-[0_0_0_1px_var(--desk-border)]"
      >
        {thread.parts.map((part, index) => (
          <div key={index} className="flex gap-[12px]">
            <div className="flex flex-col items-center gap-[4px]">
              <DeskAvatar name={channel?.name || ''} src={channel?.picture && !channel.picture.includes('no-picture') ? channel.picture : null} size={32} />
              {index < thread.parts.length - 1 && <span aria-hidden="true" className="flex-1 w-[2px] bg-desk-border" />}
            </div>
            <div className="flex-1 min-w-0 pb-[18px] flex flex-col gap-[2px]">
              <p className="flex items-baseline gap-[6px] text-[14px] leading-[20px] text-desk-text">
                <span className="font-[700] truncate">{channel?.name}</span>
                <span className="font-[500] text-desk-muted truncate">{channel?.display ? `@${channel.display}` : ''}</span>
                <span className={clsx('ms-auto shrink-0 text-[12px] font-[600]', part.length > 280 ? 'text-desk-danger' : 'text-desk-muted')}>
                  {t('desk_idea_part_left', '{{part}} of {{count}} · {{left}} left', {
                    part: index + 1,
                    count: thread.parts.length,
                    left: 280 - part.length,
                  })}
                </span>
              </p>
              <p className="text-[15px] leading-[23px] font-[500] text-desk-text whitespace-pre-wrap break-words">{part}</p>
            </div>
          </div>
        ))}
        {!!thread.caution && (
          <p className="pb-[16px]">
            <DeskBadge tone="warning">{thread.caution}</DeskBadge>
          </p>
        )}
      </article>
    </div>
  );
};
