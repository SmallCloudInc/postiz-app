'use client';

import { FC, useEffect, useId, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskAutosizeTextarea } from '@gitroom/frontend/components/desk/ui/autosize.textarea';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskEmptyState, DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskIdeaWaiting } from '@gitroom/frontend/components/desk/ideas/desk.idea.waiting';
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

  // Remove all: the run he is asked about
  const [removing, setRemoving] = useState<{ id: string; title: string; notes: IdeaNote[] } | null>(null);
  const removeAll = async () => {
    setBusy(true);
    await change('DELETE', `/${idea.id}/notes?requestId=${encodeURIComponent(removing!.id)}`);
    setRemoving(null);
    await reload();
    setBusy(false);
    // the button he pressed is gone with its notes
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
          <DeskIdeaWaiting
            request={request!}
            title={t('desk_idea_gathering', 'Gathering notes…')}
            detail={request!.guidance}
            busy={busy}
            onCancel={cancel}
            onRetry={() => ask(request!.guidance || '')}
          />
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
          {/* his own notes need no heading when they are all there is */}
          {(group.id !== 'mine' || waiting || groups.length > 1) && (
            <GroupHeading
              title={group.title}
              count={group.notes.length}
              latest={group.latest && !waiting}
              onRemove={group.id === 'mine' ? undefined : () => setRemoving(group)}
            />
          )}
          <ul>
            {group.notes.map((note) => (
              <NoteRow key={note.id} ideaId={idea.id} note={note} reload={reload} />
            ))}
          </ul>
        </div>
      ))}
      <AddNote ideaId={idea.id} reload={reload} />
      <DeskDialog
        open={!!removing}
        onClose={() => !busy && setRemoving(null)}
        role="alertdialog"
        title={
          removing?.notes.length === 1
            ? t('desk_idea_remove_title_one', 'Remove 1 note?')
            : t('desk_idea_remove_title', 'Remove {{count}} notes?', { count: removing?.notes.length })
        }
        description={t('desk_idea_remove_text', 'This can’t be undone. Other notes stay.')}
        footer={
          <>
            <DeskButton disabled={busy} onClick={() => setRemoving(null)}>
              {t('desk_cancel', 'Cancel')}
            </DeskButton>
            <DeskButton variant="danger" loading={busy} onClick={removeAll}>
              {t('desk_idea_remove_all', 'Remove all')}
            </DeskButton>
          </>
        }
      >
        <p className="text-[14px] font-[500] text-desk-text line-clamp-2 break-words">{removing?.title}</p>
      </DeskDialog>
    </section>
  );
};

// One small line over a group of notes (SMA-119). Guidance too long for it is
// cut, and pressing the line shows all of it.
const GroupHeading: FC<{ title: string; count: number; latest: boolean; onRemove?: () => void }> = ({
  title,
  count,
  latest,
  onRemove,
}) => {
  const t = useT();
  const id = useId();
  const text = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // all of it shows while open: nothing to measure
    if (open) {
      return;
    }
    const el = text.current!;
    const observer = new ResizeObserver(() => setCut(el.scrollWidth > el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);
  return (
    <div className="pt-[6px] flex items-start gap-[8px] text-[12px] leading-[18px] font-[600] text-desk-muted">
      <h3 className="group relative min-w-0 py-[5px] flex gap-[6px]">
        <span
          ref={text}
          id={id}
          className={clsx('min-w-0', open ? 'whitespace-pre-wrap break-words' : 'truncate', cut && 'group-hover:text-desk-text')}
        >
          {title}
        </span>
        <span className="shrink-0">{count}</span>
        {cut && (
          // covers the whole line
          <button
            type="button"
            aria-expanded={open}
            aria-label={t('desk_idea_full_guidance', 'Show full text')}
            onClick={() => setOpen(!open)}
            className="h-[18px] shrink-0 rounded-[4px] group-hover:text-desk-text after:absolute after:inset-0"
          >
            <DeskIcon name="chevron" size={14} className={clsx(open && 'rotate-180')} />
          </button>
        )}
      </h3>
      {latest && (
        <span className="h-[28px] shrink-0 flex items-center">
          <DeskBadge tone="success">{t('desk_idea_new_notes', 'New')}</DeskBadge>
        </span>
      )}
      {!!onRemove && (
        <button
          type="button"
          aria-describedby={id}
          onClick={onRemove}
          className="ms-auto h-[28px] px-[6px] shrink-0 rounded-[6px] whitespace-nowrap hover:text-desk-danger hover:bg-desk-subtle"
        >
          {t('desk_idea_remove_all', 'Remove all')}
        </button>
      )}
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
