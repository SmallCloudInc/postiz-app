'use client';

import { FC, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { usePathname, useRouter } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskRail, useDeskPages } from '@gitroom/frontend/components/desk/desk.rail';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { useDeskShortcut } from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';
import { DeskCommandPalette } from '@gitroom/frontend/components/desk/shortcuts/desk.command.palette';
import { DeskShortcutsSheet } from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts.sheet';
import {
  DeskShellContext,
  useDeskShell,
} from '@gitroom/frontend/components/desk/desk.shell.context';

const railKey = 'desk-rail-collapsed';

// Rail + content. Owns the shell state (collapsed rail, right panel, focus
// mode) and the global shortcuts, palette and cheat sheet.
export const DeskShell: FC<{ children: ReactNode }> = ({ children }) => {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const pages = useDeskPages();

  // The shell renders only on the client (after /user/self), so the saved
  // rail state can be read up front with no flash.
  const [railCollapsed, setRailCollapsed] = useState(
    () => localStorage.getItem(railKey) === '1'
  );
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [railSlot, setRailSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setMobileRailOpen(false);
  }, [pathname]);

  const toggleRail = useCallback(() => {
    setRailCollapsed((c) => {
      localStorage.setItem(railKey, c ? '0' : '1');
      return !c;
    });
  }, []);
  const togglePanel = useCallback(() => setPanelOpen((o) => !o), []);
  const toggleFocus = useCallback(() => setFocusMode((f) => !f), []);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const newDraft = useCallback(() => router.push('/write'), [router]);
  useDeskShortcut('mod+k', openPalette, {
    description: t('desk_shortcut_palette', 'Command palette'),
    allowInInputs: true,
  });
  useDeskShortcut('?', openShortcuts, {
    description: t('desk_shortcut_sheet', 'Keyboard shortcuts'),
    byCharacter: true,
  });
  useDeskShortcut('bracketleft', toggleRail, {
    description: t('desk_shortcut_rail', 'Collapse or expand the rail'),
  });
  useDeskShortcut('bracketright', togglePanel, {
    description: t('desk_shortcut_panel', 'Show or hide the side panel'),
  });
  useDeskShortcut('mod+period', toggleFocus, {
    description: t('desk_shortcut_focus', 'Focus mode'),
    group: 'editor',
    allowInInputs: true,
  });
  // on Queue, n is "next free slot" for the selected post; on Ideas, New idea
  useDeskShortcut('n', newDraft, {
    description: t('desk_shortcut_new_draft', 'New draft'),
    group: 'list',
    enabled: pathname !== '/queue' && pathname !== '/ideas',
  });

  const state = useMemo(
    () => ({
      railCollapsed,
      toggleRail,
      mobileRailOpen,
      setMobileRailOpen,
      panelOpen,
      togglePanel,
      focusMode,
      toggleFocus,
      openPalette,
      openShortcuts,
      railSlot,
      setRailSlot,
    }),
    [railCollapsed, toggleRail, mobileRailOpen, panelOpen, togglePanel, focusMode, toggleFocus, openPalette, openShortcuts, railSlot]
  );

  return (
    <DeskShellContext.Provider value={state}>
      {pages.map((page) => (
        <DeskGoTo
          key={page.href}
          keys={page.keys}
          href={page.href}
          label={page.label}
        />
      ))}
      {!focusMode && (
        <>
          {mobileRailOpen && (
            <div
              className="md:hidden fixed inset-0 z-[40] bg-[var(--desk-scrim)]"
              onClick={() => setMobileRailOpen(false)}
              aria-hidden="true"
            />
          )}
          <DeskRail />
        </>
      )}
      <div className="flex-1 min-w-0 flex">{children}</div>
      <DeskCommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <DeskShortcutsSheet open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </DeskShellContext.Provider>
  );
};

// `g` then a letter goes to a page. One component per page keeps each
// useHotkeys call at the top level of its own component.
const DeskGoTo: FC<{
  keys: string;
  href: string;
  label: string;
}> = ({ keys, href, label }) => {
  const t = useT();
  const router = useRouter();
  const go = useCallback(() => router.push(href), [router, href]);
  useDeskShortcut(`g>${keys}`, go, {
    description: t('desk_shortcut_go_to', 'Go to {{page}}', { page: label }),
    group: 'navigate',
  });
  return null;
};

// A desk page: top bar, centred column (~640px), an optional right panel
// and optional content for the rail. Focus mode hides the rail and panel.
// With `crumb`, the top bar shows the title as a small crumb and the page
// renders its own heading (the only <h1>).
export const DeskPage: FC<{
  title: ReactNode;
  crumb?: boolean;
  actions?: ReactNode;
  panel?: ReactNode;
  rail?: ReactNode;
  panelLabel?: string;
  width?: number;
  children: ReactNode;
}> = ({ title, crumb, actions, panel, rail, panelLabel, width = 640, children }) => {
  const t = useT();
  const {
    panelOpen,
    focusMode,
    toggleFocus,
    mobileRailOpen,
    setMobileRailOpen,
    railSlot,
  } = useDeskShell();
  const showPanel = !!panel && panelOpen && !focusMode;
  return (
    <>
      {!!rail && !!railSlot && createPortal(rail, railSlot)}
      <main className="flex-1 min-w-0 flex flex-col">
        <header className="h-[60px] shrink-0 flex items-center gap-[8px] px-[20px]">
          {!focusMode && (
            <DeskIconButton
              icon="menu"
              className="md:hidden"
              label={t('desk_open_menu', 'Open menu')}
              aria-expanded={mobileRailOpen}
              aria-controls="desk-rail"
              onClick={() => setMobileRailOpen(true)}
            />
          )}
          {crumb ? (
            <span className="text-[13px] leading-[16px] font-[600] text-desk-text truncate">
              {title}
            </span>
          ) : (
            <h1 className="text-[18px] font-[700] tracking-[-0.01em] text-desk-text truncate">
              {title}
            </h1>
          )}
          <div className="ms-auto flex items-center gap-[8px]">
            {actions}
            <DeskIconButton
              icon="focus"
              active={focusMode}
              aria-pressed={focusMode}
              label={
                focusMode
                  ? t('desk_exit_focus', 'Exit focus mode')
                  : t('desk_enter_focus', 'Focus mode')
              }
              onClick={toggleFocus}
            />
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">
          <div
            className="mx-auto px-[20px] md:px-[32px] pt-[24px] pb-[80px]"
            style={{ maxWidth: width + 64 }}
          >
            {children}
          </div>
        </div>
      </main>
      {showPanel && (
        <aside
          aria-label={panelLabel || t('desk_side_panel', 'Side panel')}
          className={clsx(
            'hidden lg:flex w-[var(--desk-panel)] shrink-0 flex-col gap-[16px] overflow-y-auto',
            'border-s border-desk-border bg-desk-surface px-[20px] py-[16px]'
          )}
        >
          {panel}
        </aside>
      )}
    </>
  );
};
