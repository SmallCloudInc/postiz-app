'use client';

import { FC, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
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
import { DeskIdeaSchedule, useSeriesPlan } from '@gitroom/frontend/components/desk/ideas/desk.idea.schedule';
import {
  formatDayTime,
  formatSlotTime,
  DESK_TIMEZONE,
} from '@gitroom/frontend/components/desk/write/desk.write.schedule';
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
        <p
          role="alert"
          className="px-[12px] py-[8px] rounded-[8px] bg-desk-danger-soft text-desk-danger text-[13px] font-[600]"
        >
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
  const params = useSearchParams();
  const change = useIdeaChange();
  const templates = useIdeaTemplates();
  const [picking, setPicking] = useState<IdeaTemplate | null>(null);
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLElement>(null);
  // the posts in the Schedule dialog
  const [scheduling, setScheduling] = useState<IdeaVariation | null>(null);

  const request = idea.variationsRequest;
  const waiting = isWaiting(request);
  const asked = templates.find((template) => template.id === request?.template);
  // the kinds that have variations, and the one Grok Bot is writing (SMA-120)
  const kinds = [
    { value: 'single' as const, label: t('desk_idea_view_single', 'Single posts') },
    { value: 'series' as const, label: t('desk_template_series_kind', 'Series') },
    { value: 'thread' as const, label: t('desk_template_thread', 'Thread') },
  ];
  const offered = kinds.filter(
    ({ value }) => (waiting && asked?.output === value) || !!latestVariations(idea, value).length
  );
  // the view in the URL, else the kind he asked for last, else the first one.
  // With nothing to show, the first two still pick what the empty page says.
  const wanted = [kinds.find(({ value }) => value === params.get('view'))?.value, asked?.output];
  const view: IdeaOutput =
    wanted.find((output) => offered.some(({ value }) => value === output)) ||
    offered[0]?.value ||
    wanted.find(Boolean) ||
    'single';
  // not router.replace: it waits for the server, so the idea could load first
  // and show the old view for a moment
  const show = (next: IdeaOutput) =>
    window.history.replaceState(null, '', `/ideas/${idea.id}/variations?view=${next}`);

  const variations = latestVariations(idea, view);
  const template = templates.find((item) => item.id === variations[0]?.template);
  // what "Get more" and an empty view ask for
  const again: IdeaTemplate = template?.id || (view === 'single' ? 'build_log' : view);

  const plan = useSeriesPlan(view === 'series' ? variations : [], reload);

  const act = async (method: 'POST' | 'DELETE', body?: object) => {
    setBusy(true);
    await change(method, `/${idea.id}/variations-request`, body);
    await reload();
    setBusy(false);
    // the button he pressed can be gone
    panel.current?.focus({ preventScroll: true });
  };

  return (
    <DeskPage
      crumb
      width={960}
      title={
        <Link
          href={`/ideas/${idea.id}`}
          className="inline-flex items-center gap-[6px] text-desk-muted hover:text-desk-text"
        >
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
            {!!plan.ready.length && (
              <DeskButton variant="primary" loading={plan.busy} onClick={plan.scheduleReady}>
                {t('desk_idea_schedule_edited', 'Schedule {{count}} edited', { count: plan.ready.length })}
              </DeskButton>
            )}
          </>
        )
      }
    >
      <section
        ref={panel}
        tabIndex={-1}
        data-desk-ring="off"
        aria-label={t('desk_idea_variations', 'Variations')}
        className="outline-none flex flex-col gap-[20px]"
      >
        <div className="flex flex-wrap items-end gap-[16px]">
          <div className="flex-1 min-w-[240px] flex flex-col gap-[4px]">
            <h1 className="text-[28px] leading-[34px] font-[700] tracking-[-0.02em] text-desk-text">
              {template?.name || t('desk_idea_variations', 'Variations')}
            </h1>
            <p className="text-[14px] leading-[20px] font-[500] text-desk-muted">
              {view === 'series'
                ? t('desk_idea_series_hint', 'One post a day. Each one stands on its own.')
                : view === 'thread'
                ? t('desk_idea_thread_hint', 'Edit one in Write to unlock Schedule.')
                : t('desk_idea_single_hint', 'Starting points from Grok Bot. Edit one in Write to unlock Schedule.')}
            </p>
          </div>
          {offered.length > 1 && (
            <DeskTabs<IdeaOutput>
              variant="segmented"
              className="whitespace-nowrap"
              label={t('desk_idea_variations', 'Variations')}
              value={view}
              onChange={show}
              items={offered}
            />
          )}
        </div>

        {waiting && (
          <DeskIdeaWaiting
            request={request!}
            title={t('desk_idea_writing_variations', 'Writing variations…')}
            detail={[asked?.name, request!.direction].filter(Boolean).join(' · ')}
            busy={busy}
            onCancel={() => act('DELETE')}
            onRetry={() => act('POST', { template: request!.template, direction: request!.direction || '' })}
          />
        )}
        {request?.status === 'done' && !!request.message && (
          <p
            role="status"
            className="px-[12px] py-[10px] rounded-[10px] bg-desk-warning-soft text-[13px] leading-[19px] font-[600] text-desk-warning"
          >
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
          <SeriesView idea={idea} variations={variations} plan={plan.days} onSchedule={setScheduling} />
        ) : view === 'thread' ? (
          <ThreadView key={variations[0].requestId} idea={idea} variations={variations} onSchedule={setScheduling} />
        ) : (
          <div className="grid gap-[16px] md:grid-cols-2">
            {variations.map((variation) => (
              <SingleCard key={variation.id} idea={idea} variation={variation} onSchedule={setScheduling} />
            ))}
          </div>
        )}
      </section>
      <DeskIdeaSchedule
        postId={scheduling?.post?.id || null}
        onClose={() => setScheduling(null)}
        onScheduled={reload}
      />
      <DeskIdeaTemplates
        idea={idea}
        open={picking}
        onClose={() => setPicking(null)}
        onAsked={async (output) => {
          show(output);
          await reload();
          panel.current?.focus({ preventScroll: true });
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

// his text once he made a post of it, else Grok Bot's
const words = (variation: IdeaVariation) => (variation.post?.parts.length ? variation.post.parts : variation.parts);

const VariationBadge: FC<{ variation: IdeaVariation }> = ({ variation: { post } }) => {
  const t = useT();
  if (post?.state === 'PUBLISHED') {
    return <DeskBadge tone="success">{t('desk_ideas_posted', 'Posted')}</DeskBadge>;
  }
  if (post?.state === 'ERROR') {
    return <DeskBadge tone="danger">{t('desk_ideas_failed', 'Failed')}</DeskBadge>;
  }
  if (post?.state === 'QUEUE') {
    return (
      <DeskBadge tone="accent">
        {t('desk_idea_scheduled_for', 'Scheduled · {{time}}', { time: formatDayTime(new Date(post.publishDate)) })}
      </DeskBadge>
    );
  }
  return post?.edited ? (
    <DeskBadge tone="success">{t('desk_idea_edited', 'Edited by you')}</DeskBadge>
  ) : (
    <DeskBadge>{t('desk_idea_not_edited', 'Not edited')}</DeskBadge>
  );
};

const linkClass =
  'h-[34px] px-[12px] inline-flex items-center rounded-[8px] text-[13px] font-[600] whitespace-nowrap bg-desk-bg text-desk-text shadow-[inset_0_0_0_1px_var(--desk-border)] hover:bg-desk-surface';

// Edit in Write and Schedule, which unlocks once he changed the words
const VariationActions: FC<{
  idea: IdeaDetail;
  variation: IdeaVariation;
  primary?: boolean;
  onSchedule: (variation: IdeaVariation) => void;
}> = ({ idea, variation, primary, onSchedule }) => {
  const t = useT();
  const { post } = variation;
  if (post?.state === 'PUBLISHED') {
    return post.releaseURL ? (
      <a href={post.releaseURL} target="_blank" rel="noreferrer" className={linkClass}>
        {t('desk_write_view_on_x', 'View on X')}
      </a>
    ) : null;
  }
  if (post?.state === 'ERROR') {
    return (
      <Link href="/queue" className={linkClass}>
        {t('desk_publish_view_queue', 'View in Queue')}
      </Link>
    );
  }
  const ready = post?.state === 'DRAFT' && post.edited;
  const query = new URLSearchParams({
    ...(post ? { draft: post.id } : {}),
    idea: idea.id,
    variation: variation.id,
  });
  return (
    <span className="flex items-center gap-[8px] shrink-0">
      <Link href={`/write?${query}`} className={linkClass}>
        {t('desk_idea_edit_in_write', 'Edit in Write')}
      </Link>
      {post?.state !== 'QUEUE' && (
        <DeskButton
          variant={ready && primary ? 'primary' : 'secondary'}
          disabled={!ready}
          onClick={() => onSchedule(variation)}
        >
          {t('desk_write_schedule', 'Schedule')}
        </DeskButton>
      )}
    </span>
  );
};

interface VariationViewProps {
  idea: IdeaDetail;
  onSchedule: (variation: IdeaVariation) => void;
}

const SingleCard: FC<VariationViewProps & { variation: IdeaVariation }> = ({ idea, variation, onSchedule }) => {
  const t = useT();
  const text = words(variation).join('\n\n');
  return (
    <article
      aria-label={variation.angle}
      data-variation={variation.id}
      className="px-[20px] pt-[18px] pb-[16px] flex flex-col gap-[14px] rounded-[12px] shadow-[0_0_0_1px_var(--desk-border)]"
    >
      <h2 className="flex items-center gap-[8px] text-[13px] font-[700] text-desk-text">
        <Letter position={variation.position} />
        {variation.angle}
        <span className="ms-auto">
          <VariationBadge variation={variation} />
        </span>
      </h2>
      <p className="flex-1 text-[15px] leading-[23px] font-[500] text-desk-text whitespace-pre-wrap break-words">
        {text}
      </p>
      {!!variation.outline && (
        <details className="text-[13px] leading-[20px] font-[500] text-desk-muted">
          <summary className="cursor-pointer font-[600]">{t('desk_idea_outline', 'Article outline')}</summary>
          <p className="pt-[6px] whitespace-pre-wrap break-words">{variation.outline}</p>
        </details>
      )}
      <div className="pt-[14px] flex flex-wrap items-center gap-[8px] border-t border-desk-border text-[12px] font-[600] text-desk-muted">
        {t('desk_idea_characters', '{{count}} characters', { count: text.length })}
        {!!variation.caution && <DeskBadge tone="warning">{variation.caution}</DeskBadge>}
        <span className="ms-auto">
          <VariationActions primary idea={idea} variation={variation} onSchedule={onSchedule} />
        </span>
      </div>
    </article>
  );
};

const etDay = (date: Date, options: Intl.DateTimeFormatOptions) =>
  date.toLocaleDateString('en-US', { timeZone: DESK_TIMEZONE, ...options });

const SeriesView: FC<VariationViewProps & { variations: IdeaVariation[]; plan: Record<string, Date> }> = ({
  idea,
  variations,
  plan,
  onSchedule,
}) => {
  const t = useT();
  return (
    <>
      <ol className="rounded-[12px] shadow-[0_0_0_1px_var(--desk-border)] divide-y divide-desk-border">
        {variations.map((variation) => (
          <li
            key={variation.id}
            data-variation={variation.id}
            className="px-[20px] py-[18px] flex flex-wrap md:flex-nowrap items-center gap-x-[20px] gap-y-[12px]"
          >
            <SeriesDay day={variation.position + 1} at={plan[variation.id]} />
            <div className="order-last md:order-none basis-full md:basis-0 flex-1 min-w-0 flex flex-col gap-[6px]">
              <h2 className="min-h-[22px] flex flex-wrap items-center gap-[8px] text-[13px] font-[700] text-desk-muted">
                {variation.angle}
                <VariationBadge variation={variation} />
                {!!variation.caution && <DeskBadge tone="warning">{variation.caution}</DeskBadge>}
              </h2>
              <p className="text-[15px] leading-[23px] font-[500] text-desk-text whitespace-pre-wrap break-words">
                {words(variation).join('\n\n')}
              </p>
            </div>
            <span className="ms-auto">
              <VariationActions idea={idea} variation={variation} onSchedule={onSchedule} />
            </span>
          </li>
        ))}
      </ol>
      <p className="text-[13px] leading-[18px] font-[500] text-desk-muted">
        {t(
          'desk_idea_series_note',
          'Posts go into your normal slots with a few minutes of jitter. Move any of them later in Queue.'
        )}
      </p>
    </>
  );
};

const SeriesDay: FC<{ day: number; at?: Date }> = ({ day, at }) => {
  const t = useT();
  return (
    <span className="w-[72px] shrink-0 flex flex-col gap-[2px]">
      <span className="text-[16px] leading-[22px] font-[700] text-desk-text">
        {at ? etDay(at, { weekday: 'short' }) : t('desk_idea_day', 'Day {{day}}', { day })}
      </span>
      {!!at && (
        <span className="text-[13px] leading-[18px] font-[600] text-desk-muted">
          {etDay(at, { month: 'short', day: 'numeric' })}
          <br />
          {formatSlotTime(at)}
        </span>
      )}
    </span>
  );
};

const ThreadView: FC<VariationViewProps & { variations: IdeaVariation[] }> = ({ idea, variations, onSchedule }) => {
  const t = useT();
  const { data: channelId } = useDeskChannelId();
  const { data: integrations } = useIntegrationList();
  const channel = (integrations || []).find((i: { id: string }) => i.id === channelId);
  const [selected, setSelected] = useState(variations[0].id);
  const thread = variations.find((variation) => variation.id === selected) || variations[0];
  const parts = words(thread);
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
                {words(variation)[0]}
              </span>
              <span className="flex items-center justify-between gap-[8px] text-[12px] font-[600] text-desk-muted">
                {t('desk_idea_posts', '{{count}} posts', { count: words(variation).length })}
                <VariationBadge variation={variation} />
              </span>
            </button>
          );
        })}
      </div>
      <article
        aria-label={thread.angle}
        data-variation={thread.id}
        className="flex-1 min-w-0 w-full rounded-[12px] shadow-[0_0_0_1px_var(--desk-border)]"
      >
        <div className="px-[20px] pt-[20px] pb-[4px]">
          {parts.map((part, index) => (
            <div key={index} className="flex gap-[12px]">
              <div className="flex flex-col items-center gap-[4px]">
                <DeskAvatar
                  name={channel?.name || ''}
                  src={channel?.picture && !channel.picture.includes('no-picture') ? channel.picture : null}
                  size={32}
                />
                {index < parts.length - 1 && <span aria-hidden="true" className="flex-1 w-[2px] bg-desk-border" />}
              </div>
              <div className="flex-1 min-w-0 pb-[18px] flex flex-col gap-[2px]">
                <p className="flex items-baseline gap-[6px] text-[14px] leading-[20px] text-desk-text">
                  <span className="font-[700] truncate">{channel?.name}</span>
                  <span className="font-[500] text-desk-muted truncate">
                    {channel?.display ? `@${channel.display}` : ''}
                  </span>
                  <span
                    className={clsx(
                      'ms-auto shrink-0 text-[12px] font-[600]',
                      part.length > 280 ? 'text-desk-danger' : 'text-desk-muted'
                    )}
                  >
                    {t('desk_idea_part_left', '{{part}} of {{count}} · {{left}} left', {
                      part: index + 1,
                      count: parts.length,
                      left: 280 - part.length,
                    })}
                  </span>
                </p>
                <p className="text-[15px] leading-[23px] font-[500] text-desk-text whitespace-pre-wrap break-words">
                  {part}
                </p>
              </div>
            </div>
          ))}
          {!!thread.caution && (
            <p className="pb-[16px]">
              <DeskBadge tone="warning">{thread.caution}</DeskBadge>
            </p>
          )}
        </div>
        <div className="px-[20px] py-[14px] flex flex-wrap items-center gap-[8px] border-t border-desk-border">
          <span className="flex-1 text-[13px] font-[600] text-desk-muted">
            {t('desk_idea_thread_together', 'Goes out together, in one slot')}
          </span>
          <VariationActions primary idea={idea} variation={thread} onSchedule={onSchedule} />
        </div>
      </article>
    </div>
  );
};
