'use client';

import {
  createContext,
  FC,
  MutableRefObject,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from 'react';
import {
  HotkeysProvider,
  useHotkeys,
  useHotkeysContext,
} from 'react-hotkeys-hook';

// Shortcut scopes. `global` is always on; a page turns `editor` or `list`
// on while it needs them (useDeskShortcutScope).
export type DeskShortcutScope = 'global' | 'editor' | 'list';
export type DeskShortcutGroup = 'navigate' | 'actions' | 'editor' | 'list';

export interface DeskShortcutOptions {
  // What the `?` sheet and the palette show. A shortcut with no
  // description still works but is left off the sheet.
  description?: string;
  group?: DeskShortcutGroup;
  scope?: DeskShortcutScope;
  // Shortcuts never fire while typing in an input, textarea or
  // contenteditable, unless they opt in here (⌘K, ⌘↵ in the editor).
  allowInInputs?: boolean;
  enabled?: boolean;
  // Match the produced character (`?`) instead of the physical key, so the
  // shortcut works on every keyboard layout. Modifiers are then ignored.
  byCharacter?: boolean;
}

// How many desk dialogs are open (palette, cheat sheet, confirms, pickers,
// any DeskDialog). While one is, shortcuts stay registered, so the sheet can
// list them, but their keys do nothing and reach the dialog instead.
const OpenDialogsContext = createContext<MutableRefObject<number>>({ current: 0 });

// Counts the calling dialog as open while `open` is true (DeskDialog).
export const useDeskDialogBlocksShortcuts = (open: boolean) => {
  const openDialogs = useContext(OpenDialogsContext);
  useEffect(() => {
    if (!open) {
      return;
    }
    openDialogs.current += 1;
    return () => {
      openDialogs.current -= 1;
    };
  }, [open, openDialogs]);
};

export const DeskShortcutsProvider: FC<{ children: ReactNode }> = ({
  children,
}) => {
  const openDialogs = useRef(0);
  return (
    <OpenDialogsContext.Provider value={openDialogs}>
      <HotkeysProvider initiallyActiveScopes={['global']}>{children}</HotkeysProvider>
    </OpenDialogsContext.Provider>
  );
};

// Keys use react-hotkeys-hook syntax: `mod+k`, `shift+slash`, and `g>w` for
// a sequence (press g, then w).
export const useDeskShortcut = (
  keys: string,
  handler: () => void,
  {
    description,
    group = 'actions',
    scope = 'global',
    allowInInputs = false,
    enabled = true,
    byCharacter = false,
  }: DeskShortcutOptions = {}
) => {
  const openDialogs = useContext(OpenDialogsContext);
  // Behind a dialog, a plain key (Esc, a letter, ?) is left alone so the
  // dialog gets it: not handled, and its default not prevented. ⌘/Ctrl
  // combos are still swallowed, so ⌘K doesn't open the browser's search.
  // Stable, since useHotkeys re-registers when an option changes.
  const ignoreBehindDialog = useCallback(
    (e: KeyboardEvent) => !!openDialogs.current && !e.metaKey && !e.ctrlKey,
    [openDialogs]
  );
  return useHotkeys(
    keys,
    () => {
      // sequences (g, then q) skip ignoreEventWhen, so check here too
      if (!openDialogs.current) {
        handler();
      }
    },
    {
      scopes: [scope],
      description,
      metadata: { group },
      enabled,
      enableOnFormTags: allowInInputs,
      enableOnContentEditable: allowInInputs,
      preventDefault: true,
      ignoreEventWhen: ignoreBehindDialog,
      useKey: byCharacter,
      ignoreModifiers: byCharacter,
    },
    [handler]
  );
};

// Turns a scope on while the calling component is mounted and `active`.
export const useDeskShortcutScope = (scope: DeskShortcutScope, active = true) => {
  const { enableScope, disableScope } = useHotkeysContext();
  useEffect(() => {
    if (!active || scope === 'global') {
      return;
    }
    enableScope(scope);
    return () => disableScope(scope);
  }, [scope, active, enableScope, disableScope]);
};

export interface DeskRegisteredShortcut {
  keys: string[];
  // true when `keys` are pressed one after another (g, then w)
  sequence: boolean;
  description: string;
  group: DeskShortcutGroup;
}

// Every mounted shortcut that has a description: the registry behind the
// `?` sheet. One entry per description, so a shortcut bound twice shows once.
export const useDeskShortcutRegistry = (): DeskRegisteredShortcut[] => {
  const { hotkeys } = useHotkeysContext();
  const seen = new Set<string>();
  return hotkeys.flatMap((h) => {
    if (!h.description || seen.has(h.description)) {
      return [];
    }
    seen.add(h.description);
    const modifiers = [
      h.mod && 'mod',
      h.meta && 'meta',
      h.ctrl && 'ctrl',
      h.alt && 'alt',
      h.shift && 'shift',
    ].filter(Boolean) as string[];
    const keys = h.isSequence ? [...(h.keys || [])] : [...modifiers, ...(h.keys || [])];
    return [
      {
        keys,
        sequence: !!h.isSequence,
        description: h.description,
        group: ((h.metadata?.group as DeskShortcutGroup) || 'actions'),
      },
    ];
  });
};
