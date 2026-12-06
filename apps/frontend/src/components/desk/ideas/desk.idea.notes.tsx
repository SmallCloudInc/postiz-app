'use client';

import { FC, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskAutosizeTextarea } from '@gitroom/frontend/components/desk/ui/autosize.textarea';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskEmptyState, DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import {
  IdeaDetail,
  IdeaNote,
  isUnanswered,
  isWaiting,
  useIdeaChange,
  useWaitingClock,
} from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';

// The Notes panel (SMA-111): ask Grok Bot for notes, with or without
// guidance, as often as he likes. Each run adds its own group; nothing is
// replaced.
export const DeskIdeaNotes: FC<{
  idea: IdeaDetail;
  reload: () => Promise<unknown>;
  // saves what he just typed, so Grok Bot reads it
  beforeAsk: () => Promise<void>;
}> = ({ idea, reload, beforeAsk }) => {
  const t = useT();
  const change = useIdeaChange();
  const [guidance, setGuidance] = useState('');
  const [busy, setBusy] = useState(false);
  const request = idea.notesRequest;
  const waiting = isWaiting(request);
  useWaitingClock(waiting);
  // the box he was in goes away while Grok Bot works: focus goes to the panel
  const panel = useRef<HTMLElement>(null);

  const ask = async (text: string) => {
    setBusy(true);
    await beforeAsk();
    if (await change('POST', `/${idea.id}/notes-request`, { guidance: text })) {
      setGuidance('');
    }
    await reload();
    setBusy(false);
    panel.current?.focus({ preventScroll: true });
  };
  const cancel = async () => {
    setBusy(true);
    await change('DELETE', `/${idea.id}/notes-request`);
    await reload();
    setBusy(false);
    panel.current?.focus({ preventScroll: true });
  };

  // newest run first, then his own notes
  const groups = useMemo(() => {
    const runs = [...new Set(idea.notes.filter((n) => n.requestId).map((n) => n.requestId))];
    const mine = idea.notes.filter((n) => !n.requestId).reverse();
    return [
      ...runs.map((id, index) => {
        const notes = idea.notes.filter((n) => n.requestId === id);
        return {
          id: id!,
          title: notes[0].guidance || t('desk_idea_from_idea', 'From your idea'),
          latest: !index && runs.length > 1,
          notes,
        };
      }),
      ...(mine.length
        ? [{ id: 'mine', title: t('desk_idea_your_notes', 'Your notes'), latest: false, notes: mine }]
        : []),
    ];
  }, [idea.notes, t]);
  // one plain run needs no heading
  const headings = waiting || groups.length > 1 || !!groups[0]?.notes[0].guidance;

  return (
    <section
      ref={panel}
      tabIndex={-1}
      data-desk-ring="off"
      aria-label={t('desk_idea_notes', 'Notes')}
      className="outline-none lg:w-[400px] xl:w-[472px] shrink-0 lg:ps-[28px] lg:border-s border-desk-border flex flex-col gap-[10px]"
    >
      <div className="min-h-[28px] flex items-center gap-[8px]">
        <h2 className="text-[16px] font-[700] text-desk-text">{t('desk_idea_notes', 'Notes')}</h2>
        {!!idea.notes.length && (
          <>
            <span className="text-[13px] font-[600] text-desk-muted">{idea.notes.length}</span>
            <span className="ms-auto text-end text-[12px] font-[600] text-desk-muted">
              {t('desk_idea_notes_ticked', 'Ticked notes go into variations and images')}
            </span>
          </>
        )}
      </div>

      {waiting ? (
        <>
          <GatheringStatus idea={idea} busy={busy} onCancel={cancel} onRetry={() => ask(request!.guidance || '')} />
          {!isUnanswered(request) && <DeskSkeleton lines={idea.notes.length ? 2 : 8} className="py-[12px]" />}
        </>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(guidance);
            }}
            className="p-[12px] flex flex-col gap-[8px] rounded-[10px] shadow-[inset_0_0_0_1px_var(--desk-border)] focus-within:shadow-[inset_0_0_0_1px_var(--desk-accent),0_0_0_3px_var(--desk-accent-soft)]"
          >
            <DeskAutosizeTextarea
              tone="editor"
              minRows={1}
              maxLength={1000}
              value={guidance}
              onChange={(e) => setGuidance(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !busy) {
                  e.preventDefault();
                  ask(guidance);
                }
              }}
              aria-label={t('desk_idea_guidance', 'What should Grok Bot look for?')}
              placeholder={t('desk_idea_guidance_placeholder', 'What should Grok Bot look for? A process, a project…')}
              className="!text-[14px] !leading-[20px]"
            />
            <div className="flex items-center gap-[8px]">
              <span className="flex-1 text-[12px] font-[600] text-desk-muted">
                {t('desk_idea_guidance_hint', 'Optional. Empty uses just your idea.')}
              </span>
              <DeskButton type="submit" variant={idea.notes.length ? 'secondary' : 'primary'} loading={busy}>
                {idea.notes.length ? t('desk_idea_gather_more', 'Gather more') : t('desk_idea_gather', 'Gather notes')}
              </DeskButton>
            </div>
          </form>
          {request?.status === 'done' && !!request.message && (
            <p role="status" className="px-[12px] py-[10px] rounded-[10px] bg-desk-warning-soft text-[13px] leading-[19px] font-[600] text-desk-warning">
              {t('desk_idea_bot_says', 'Grok Bot: {{message}}', { message: request.message })}
            </p>
          )}
          {!idea.notes.length && (
            <DeskEmptyState
              title={t('desk_idea_no_notes', 'No notes yet')}
              description={t(
                'desk_idea_no_notes_hint',
                'Grok Bot looks through your build history, X and the web, then saves what it finds here with sources.'
              )}
            />
          )}
        </>
      )}

      {groups.map((group) => (
        <div key={group.id} data-note-group={group.id}>
          {headings && (
            <h3 className="pt-[6px] flex items-center gap-[8px] text-[13px] leading-[18px] font-[700] text-desk-text">
              <span className="min-w-0 break-words">{group.title}</span>
              <span className="font-[600] text-desk-muted">{group.notes.length}</span>
              {group.latest && !waiting && (
                <span className="ms-auto">
                  <DeskBadge tone="success">{t('desk_idea_new_notes', 'New')}</DeskBadge>
                </span>
              )}
            </h3>
          )}
          <ul>
            {group.notes.map((note) => (
              <NoteRow key={note.id} ideaId={idea.id} note={note} reload={reload} />
            ))}
          </ul>
        </div>
      ))}
      <AddNote ideaId={idea.id} reload={reload} />
    </section>
  );
};

const GatheringStatus: FC<{
  idea: IdeaDetail;
  busy: boolean;
  onCancel: () => void;
  onRetry: () => void;
}> = ({ idea, busy, onCancel, onRetry }) => {
  const t = useT();
  const request = idea.notesRequest!;
  const minutes = Math.floor((Date.now() - new Date(request.requestedAt).getTime()) / 60000);
  const unanswered = isUnanswered(request);
  return (
    <div
      className={clsx(
        'px-[14px] py-[12px] flex items-center gap-[12px] rounded-[10px]',
        unanswered ? 'bg-desk-warning-soft' : 'bg-desk-accent-soft'
      )}
    >
      {!unanswered && (
        <span
          aria-hidden="true"
          className="w-[18px] h-[18px] shrink-0 rounded-full border-[2.5px] border-[#c5d0fb] border-t-desk-accent animate-spin"
        />
      )}
      <div className="flex-1 min-w-0">
        <p role="status" className="text-[13px] leading-[18px] font-[700] text-desk-text break-words">
          {unanswered
            ? t('desk_ideas_no_answer', 'No answer yet')
            : request.guidance || t('desk_idea_gathering_plain', 'Gathering notes about your idea')}
        </p>
        <p className="text-[13px] leading-[18px] font-[500] text-desk-muted">
          {unanswered
            ? t('desk_idea_no_answer_hint', 'Asked {{count}} min ago. It can still arrive.', { count: minutes })
            : minutes < 1
            ? t('desk_idea_asked_now', 'Asked just now. You can leave this page.')
            : t('desk_idea_asked', 'Asked {{count}} min ago. You can leave this page.', { count: minutes })}
        </p>
      </div>
      {unanswered && (
        <DeskButton size="sm" loading={busy} onClick={onRetry}>
          {t('desk_idea_retry', 'Try again')}
        </DeskButton>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={onCancel}
        className="px-[4px] py-[2px] rounded-[6px] text-[13px] font-[700] text-desk-accent hover:underline"
      >
        {t('desk_cancel', 'Cancel')}
      </button>
    </div>
  );
};

const NoteRow: FC<{ ideaId: string; note: IdeaNote; reload: () => Promise<unknown> }> = ({ ideaId, note, reload }) => {
  const t = useT();
  const change = useIdeaChange();
  const [included, setIncluded] = useState(note.included);
  useEffect(() => setIncluded(note.included), [note.included]);
  const toggle = async () => {
    setIncluded(!included);
    if (!(await change('PATCH', `/${ideaId}/notes/${note.id}`, { included: !included }))) {
      setIncluded(included);
    }
    reload();
  };
  return (
    <li className="group py-[12px] flex gap-[12px] border-b border-desk-border">
      <button
        type="button"
        role="checkbox"
        aria-checked={included}
        aria-label={t('desk_idea_use_note', 'Use this note: {{text}}', { text: note.text })}
        onClick={toggle}
        className={clsx(
          'w-[18px] h-[18px] mt-[1px] shrink-0 inline-flex items-center justify-center rounded-[5px]',
          included ? 'bg-desk-accent text-desk-on-accent' : 'bg-desk-bg shadow-[inset_0_0_0_1.5px_#a1a1aa]'
        )}
      >
        {included && <DeskIcon name="check" size={12} strokeWidth={3} />}
      </button>
      <div className="flex-1 min-w-0 flex flex-col gap-[3px]">
        <p className={clsx('text-[14px] leading-[20px] font-[500] whitespace-pre-wrap break-words', included ? 'text-desk-text' : 'text-desk-muted')}>
          {note.text}
        </p>
        {(!!note.kind || !!note.sourceLabel) && (
          <p className="text-[12px] leading-[16px] font-[600] text-desk-muted break-words">
            {note.kind}
            {!!note.kind && !!note.sourceLabel && ' · '}
            {note.sourceUrl ? (
              <a href={note.sourceUrl} target="_blank" rel="noreferrer" className="text-desk-accent hover:underline">
                {note.sourceLabel}
              </a>
            ) : (
              note.sourceLabel
            )}
          </p>
        )}
      </div>
      <DeskIconButton
        icon="trash"
        size="sm"
        label={t('desk_idea_delete_note', 'Delete note')}
        onClick={async () => {
          await change('DELETE', `/${ideaId}/notes/${note.id}`);
          reload();
        }}
        className="-my-[4px] shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      />
    </li>
  );
};

const AddNote: FC<{ ideaId: string; reload: () => Promise<unknown> }> = ({ ideaId, reload }) => {
  const t = useT();
  const change = useIdeaChange();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (busy || !text.trim()) {
      return;
    }
    setBusy(true);
    // cleared now, so he can type the next one; back when it isn't saved
    setText('');
    if (!(await change('POST', `/${ideaId}/notes`, { text }))) {
      setText((next) => next || text);
    }
    await reload();
    setBusy(false);
  };
  return (
    <div className="flex items-start gap-[8px]">
      <DeskAutosizeTextarea
        minRows={1}
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            add();
          }
        }}
        aria-label={t('desk_idea_add_note', 'Add your own note')}
        placeholder={t('desk_idea_add_note', 'Add your own note')}
      />
      {!!text.trim() && (
        <DeskButton loading={busy} onClick={add}>
          {t('desk_idea_add', 'Add')}
        </DeskButton>
      )}
    </div>
  );
};
