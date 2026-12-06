'use client';

import { createContext, useContext } from 'react';

export interface DeskShellState {
  railCollapsed: boolean;
  toggleRail: () => void;
  mobileRailOpen: boolean;
  setMobileRailOpen: (open: boolean) => void;
  panelOpen: boolean;
  togglePanel: () => void;
  focusMode: boolean;
  toggleFocus: () => void;
  openPalette: () => void;
  openShortcuts: () => void;
  // Where a page's own rail content renders (DeskPage `rail`), under the
  // account row. Write puts its Drafts | Queue | Posted list there.
  railSlot: HTMLElement | null;
  setRailSlot: (el: HTMLElement | null) => void;
}

export const DeskShellContext = createContext<DeskShellState | undefined>(
  undefined
);

export const useDeskShell = () => {
  const ctx = useContext(DeskShellContext);
  if (!ctx) {
    throw new Error('useDeskShell must be used inside DeskShell');
  }
  return ctx;
};
