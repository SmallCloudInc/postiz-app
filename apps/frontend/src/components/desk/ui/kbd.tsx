'use client';

import { FC } from 'react';

const isMac = () =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

const labels: Record<string, () => string> = {
  mod: () => (isMac() ? '⌘' : 'Ctrl'),
  meta: () => '⌘',
  ctrl: () => 'Ctrl',
  alt: () => (isMac() ? '⌥' : 'Alt'),
  shift: () => '⇧',
  enter: () => '↵',
  escape: () => 'Esc',
  slash: () => '/',
  period: () => '.',
  bracketleft: () => '[',
  bracketright: () => ']',
  arrowup: () => '↑',
  arrowdown: () => '↓',
  up: () => '↑',
  down: () => '↓',
};

// `keyLabel('mod')` → ⌘ on a Mac, Ctrl elsewhere.
export const keyLabel = (key: string) =>
  labels[key.toLowerCase()]?.() ?? (key.length === 1 ? key.toUpperCase() : key);

export const DeskKbd: FC<{ keys: string[] }> = ({ keys }) => (
  <span className="inline-flex gap-[3px]">
    {keys.map((k, i) => (
      <kbd
        key={i}
        className="min-w-[20px] h-[20px] px-[5px] inline-flex items-center justify-center rounded-[5px] border border-desk-border bg-desk-surface text-[11px] font-[700] text-desk-muted"
        style={{ fontFamily: 'inherit' }}
      >
        {keyLabel(k)}
      </kbd>
    ))}
  </span>
);
