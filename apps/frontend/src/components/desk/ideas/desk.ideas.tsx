'use client';

import { DragEvent, FC, useCallback, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { useDeskShortcut } from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';
import { DeskAutosizeTextarea } from '@gitroom/frontend/components/desk/ui/autosize.textarea';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import { DeskKbd, keyLabel } from '@gitroom/frontend/components/desk/ui/kbd';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { DeskIdeaCard, IDEA_DRAG } from '@gitroom/frontend/components/desk/ideas/desk.idea.card';
import {
  IdeaStatus,
  IdeaSummary,
  isWaiting,
  useIdeaChange,
  useIdeaColumns,
  useIdeas,
  useWaitingClock,
} from '@gitroom/frontend/components/desk/ideas/desk.ideas.data';

// /ideas (SMA-106): the Ideas board (Paper "Ideas / Board"). Four columns,
// drag between and inside them, one text box for a new idea.
export const DeskIdeas: FC = () => {
  const t = useT();
  const toast = useDeskToast();
  const columns = useIdeaColumns();
  const change = useIdeaChange();
  const { data, error, isLoading, mutate } = useIdeas();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState<IdeaStatus | null>(null);

  const ideas = useMemo(() => data?.ideas || [], [data]);
  useWaitingClock(ideas.some((idea) => isWaiting(idea.notesRequest)));
  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return ideas.filter((idea) => {
      const text = [idea.title, idea.body, ...idea.labels].join(' ').toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [ideas, search]);

  // shown in its new place at once; the board reloads after the answer
  const move = useCallback(
    async (id: string, status: IdeaStatus, beforeId?: string) => {
      const idea = ideas.find((i) => i.id === id);
      if (!idea || id === beforeId) {
        return;
      }
      const rest = ideas.filter((i) => i.id !== id);
      const at = beforeId ? rest.findIndex((i) => i.id === beforeId) : rest.length;
      rest.splice(at, 0, { ...idea, status });
      mutate({ ideas: rest }, { revalidate: false });
      await change('PUT', `/${id}/move`, { status, beforeId });
      mutate();
    },
    [ideas, mutate, change]
  );

  const remove = useCallback(
    async (idea: IdeaSummary) => {
      if (!(await change('DELETE', `/${idea.id}`))) {
        return;
      }
      mutate();
      toast.success(t('desk_ideas_deleted', 'Idea deleted'), {
        label: t('desk_queue_undo', 'Undo'),
        run: async () => {
          await change('POST', `/${idea.id}/restore`);
          mutate();
        },
      });
    },
    [change, mutate, toast, t]
  );

  useDeskShortcut('n', () => setCreating('unassigned'), {
    description: t('desk_ideas_new', 'New idea'),
    group: 'list',
  });
  useDeskShortcut('slash', () => searchRef.current?.focus(), {
    description: t('desk_ideas_search', 'Search ideas'),
    group: 'list',
  });

  return (
    <DeskPage
      title={
        <>
          {t('desk_nav_ideas', 'Ideas')}
          {!!data && <span className="ms-[10px] text-[13px] font-[600] text-desk-muted">{ideas.length}</span>}
        </>
      }
      width={1600}
      actions={
        <>
          <div className="relative w-[160px] md:w-[240px]">
            <DeskInput
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearch('');
                  e.currentTarget.blur();
                }
              }}
              aria-label={t('desk_ideas_search', 'Search ideas')}
              placeholder={t('desk_ideas_search', 'Search ideas')}
              leading={<DeskIcon name="research" />}
            />
            {!search && (
              <span aria-hidden="true" className="hidden md:block absolute end-[8px] top-[8px] pointer-events-none">
                <DeskKbd keys={['/']} />
              </span>
            )}
          </div>
          <DeskButton variant="primary" className="hidden md:inline-flex" onClick={() => setCreating('unassigned')}>
            <DeskIcon name="plus" size={14} />
            {t('desk_ideas_new', 'New idea')}
          </DeskButton>
        </>
      }
    >
      {error && !data ? (
        <p role="alert" className="px-[12px] py-[8px] rounded-[8px] bg-desk-danger-soft text-desk-danger text-[13px] font-[600]">
          {t('desk_ideas_error', 'Couldn’t load your ideas: {{message}}', { message: error.message })}
        </p>
      ) : (
        <div className="grid items-start gap-[16px] grid-cols-1 md:grid-cols-2 xl:grid-cols-4">
          {columns.map((column) => (
            <IdeaColumn
              key={column.status}
              {...column}
              ideas={shown.filter((idea) => idea.status === column.status)}
              loading={isLoading && !data}
              searching={!!search.trim()}
              onNew={() => setCreating(column.status)}
              onMove={move}
              onDelete={remove}
            />
          ))}
        </div>
      )}
      <NewIdea
        status={creating}
        label={columns.find((c) => c.status === creating)?.label || ''}
        onClose={() => setCreating(null)}
        onCreated={() => {
          // a new idea that doesn't match the search would be out of sight
          setSearch('');
          mutate();
        }}
      />
    </DeskPage>
  );
};

const IdeaColumn: FC<{
  status: IdeaStatus;
  label: string;
  ideas: IdeaSummary[];
  loading: boolean;
  searching: boolean;
  onNew: () => void;
  onMove: (id: string, status: IdeaStatus, beforeId?: string) => void;
  onDelete: (idea: IdeaSummary) => void;
}> = ({ status, label, ideas, loading, searching, onNew, onMove, onDelete }) => {
  const t = useT();
  // where a dragged card would land: above this idea, or last
  const [over, setOver] = useState<string | 'last' | null>(null);

  // above the card whose top half the pointer is on, else above the next one
  const target = (e: DragEvent) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-idea]');
    if (!card) {
      return 'last';
    }
    const { top, height } = card.getBoundingClientRect();
    const at = ideas.findIndex((idea) => idea.id === card.dataset.idea);
    return ideas[e.clientY < top + height / 2 ? at : at + 1]?.id || 'last';
  };

  return (
    <section
      aria-label={label}
      data-idea-column={status}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(IDEA_DRAG)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setOver(target(e));
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOver(null);
        }
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(IDEA_DRAG);
        if (id) {
          e.preventDefault();
          const before = target(e);
          onMove(id, status, before === 'last' ? undefined : before);
        }
        setOver(null);
      }}
      className={clsx(
        'min-w-0 p-[8px] flex flex-col gap-[8px] rounded-[14px] transition-colors',
        over ? 'bg-desk-accent-soft' : 'bg-desk-surface'
      )}
    >
      <h2 className="h-[28px] px-[6px] flex items-center gap-[8px] text-[13px] font-[700] text-desk-text">
        {label}
        <span className="font-[600] text-desk-muted">{ideas.length}</span>
      </h2>
      <button
        type="button"
        onClick={onNew}
        aria-label={t('desk_ideas_new_in', 'New idea in {{column}}', { column: label })}
        className="h-[34px] flex items-center justify-center gap-[6px] rounded-[8px] border border-dashed border-[#c9c9cf] text-[13px] font-[600] text-desk-muted hover:text-desk-text hover:bg-desk-bg transition-colors"
      >
        <DeskIcon name="plus" size={14} />
        {t('desk_ideas_new', 'New idea')}
      </button>
      {loading && <DeskSkeleton lines={4} className="p-[14px]" />}
      {searching && !ideas.length && (
        <p className="px-[6px] py-[8px] text-[13px] font-[500] text-desk-muted">
          {t('desk_ideas_no_match', 'No match here')}
        </p>
      )}
      {ideas.map((idea) => (
        <DeskIdeaCard key={idea.id} idea={idea} dropAbove={over === idea.id} onDelete={() => onDelete(idea)} />
      ))}
      {over === 'last' && <div aria-hidden="true" className="h-[2px] rounded-full bg-desk-accent" />}
    </section>
  );
};

// New idea (Paper "Ideas / Create idea"): one text box, the first line
// becomes the title. Closing keeps what he typed for the next time.
const NewIdea: FC<{
  status: IdeaStatus | null;
  label: string;
  onClose: () => void;
  onCreated: () => void;
}> = ({ status, label, onClose, onCreated }) => {
  const t = useT();
  const change = useIdeaChange();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const create = async () => {
    if (saving || !text.trim()) {
      return;
    }
    setSaving(true);
    const created = await change('POST', '', { text, status });
    setSaving(false);
    if (created) {
      setText('');
      onClose();
      onCreated();
    }
  };

  return (
    <DeskDialog open={!!status} onClose={onClose} width={600} bare title={t('desk_ideas_new', 'New idea')}>
      <div className="max-h-[60vh] overflow-y-auto px-[28px] pt-[26px] pb-[20px]">
        <DeskAutosizeTextarea
          tone="editor"
          minRows={5}
          maxLength={20000}
          readOnly={saving}
          data-desk-autofocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              create();
            }
          }}
          aria-label={t('desk_ideas_text', 'Your idea')}
          placeholder={t('desk_ideas_placeholder', 'What’s the idea?')}
        />
      </div>
      <div className="flex items-center gap-[8px] px-[28px] py-[14px] rounded-b-[14px] border-t border-desk-border bg-desk-surface">
        <span className="flex-1 text-[13px] font-[600] text-desk-muted">
          {t('desk_ideas_new_in', 'New idea in {{column}}', { column: label })}
        </span>
        <DeskButton onClick={onClose}>{t('desk_cancel', 'Cancel')}</DeskButton>
        <DeskButton variant="primary" disabled={!text.trim()} loading={saving} onClick={create}>
          {t('desk_ideas_create', 'Create idea')} {keyLabel('mod')}↵
        </DeskButton>
      </div>
    </DeskDialog>
  );
};
