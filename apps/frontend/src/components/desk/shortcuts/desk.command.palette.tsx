'use client';

import { FC, KeyboardEvent, useEffect, useId, useMemo, useState } from 'react';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskKbd } from '@gitroom/frontend/components/desk/ui/kbd';
import { DESK_SETTINGS_PATH, useDeskPages } from '@gitroom/frontend/components/desk/desk.rail';
import { useDeskShell } from '@gitroom/frontend/components/desk/desk.shell.context';

interface Command {
  id: string;
  label: string;
  hint?: string;
  section: string;
  keys: string[];
  run: () => void;
}

// ⌘K: type to filter, arrows to move, Enter to run.
export const DeskCommandPalette: FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const t = useT();
  const router = useRouter();
  const pages = useDeskPages();
  const { toggleFocus, toggleRail, togglePanel, openShortcuts } = useDeskShell();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();

  const commands = useMemo<Command[]>(() => {
    const navigate = t('desk_palette_navigate', 'Navigate');
    const actions = t('desk_palette_actions', 'Actions');
    return [
      ...pages.map((p) => ({
        id: p.href,
        label: p.label,
        hint: p.hint,
        section: navigate,
        keys: ['g', p.keys],
        run: () => router.push(p.href),
      })),
      { id: 'settings', label: t('desk_nav_settings', 'Settings'), hint: t('desk_hint_settings', 'Channels, theme and classic links'), section: navigate, keys: [], run: () => router.push(DESK_SETTINGS_PATH) },
      { id: 'new', label: t('desk_new_draft', 'New draft'), section: actions, keys: ['n'], run: () => router.push('/write') },
      { id: 'focus', label: t('desk_shortcut_focus', 'Focus mode'), section: actions, keys: ['mod', 'period'], run: toggleFocus },
      { id: 'rail', label: t('desk_shortcut_rail', 'Collapse or expand the rail'), section: actions, keys: ['bracketleft'], run: toggleRail },
      { id: 'panel', label: t('desk_shortcut_panel', 'Show or hide the side panel'), section: actions, keys: ['bracketright'], run: togglePanel },
      { id: 'sheet', label: t('desk_shortcut_sheet', 'Keyboard shortcuts'), section: actions, keys: ['?'], run: openShortcuts },
      { id: 'classic', label: t('desk_classic', 'Classic Postiz'), section: actions, keys: [], run: () => router.push('/launches') },
    ];
  }, [t, pages, router, toggleFocus, toggleRail, togglePanel, openShortcuts]);

  const results = useMemo(() => {
    // "go to q" and "q" both find Queue
    const q = query.trim().toLowerCase().replace(/^go(\s+to)?\s*/, '');
    return q ? commands.filter((c) => c.label.toLowerCase().includes(q)) : commands;
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  useEffect(() => setActive(0), [query]);

  const run = (command?: Command) => {
    if (!command) {
      return;
    }
    onClose();
    command.run();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + step + results.length) % Math.max(results.length, 1));
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      run(results[active]);
    }
  };

  return (
    <DeskDialog
      open={open}
      onClose={onClose}
      title={t('desk_shortcut_palette', 'Command palette')}
      width={600}
      bare
    >
      <div className="flex items-center h-[54px] px-[18px] border-b border-desk-border">
        <input
          data-desk-autofocus
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
          aria-label={t('desk_search_jump', 'Search or jump to')}
          placeholder={t('desk_palette_placeholder', 'Type a page or an action…')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          data-desk-ring="off"
          className="flex-1 bg-transparent text-[16px] font-[500] text-desk-text placeholder:text-desk-muted outline-none"
        />
        <DeskKbd keys={['escape']} />
      </div>
      <ul id={listId} role="listbox" className="max-h-[360px] overflow-y-auto p-[6px]">
        {results.length === 0 && (
          <li className="px-[12px] py-[16px] text-[14px] text-desk-muted">
            {t('desk_palette_empty', 'Nothing matches')}
          </li>
        )}
        {results.map((c, i) => (
          <li key={c.id} role="presentation">
            {(i === 0 || results[i - 1].section !== c.section) && (
              <div
                aria-hidden="true"
                className="px-[12px] pt-[10px] pb-[4px] text-[12px] font-[700] tracking-[0.04em] uppercase text-desk-muted">
                {c.section}
              </div>
            )}
            <div
              id={`${listId}-${c.id}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => run(c)}
              className={clsx(
                'h-[38px] px-[12px] flex items-center gap-[10px] rounded-[8px] cursor-pointer text-[14px] text-desk-text',
                i === active ? 'bg-desk-subtle font-[600]' : 'font-[500]'
              )}
            >
              <span className="flex-1 flex items-baseline gap-[8px] min-w-0">
                {c.label}
                {i === active && c.hint && (
                  <span className="text-[13px] font-[500] text-desk-muted truncate">
                    {c.hint}
                  </span>
                )}
              </span>
              {c.keys.length > 0 && <DeskKbd keys={c.keys} />}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex gap-[16px] px-[18px] py-[10px] border-t border-desk-border text-[12px] font-[600] text-desk-muted">
        <span>{t('desk_palette_move', '↑↓ to move')}</span>
        <span>{t('desk_palette_open', '↵ to open')}</span>
      </div>
    </DeskDialog>
  );
};
