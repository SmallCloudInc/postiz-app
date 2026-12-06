'use client';

import { FC } from 'react';

// Picture when there is one, otherwise initials on the soft accent.
export const DeskAvatar: FC<{
  name: string;
  src?: string | null;
  size?: number;
  onError?: () => void;
}> = ({ name, src, size = 32, onError }) => {
  const initials = name
    .replace(/^@/, '')
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        onError={onError}
        width={size}
        height={size}
        className="rounded-full object-cover shrink-0"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={name}
      className="rounded-full shrink-0 inline-flex items-center justify-center bg-desk-accent-soft text-desk-accent font-[700]"
      style={{ width: size, height: size, fontSize: Math.round(size / 2.6) }}
    >
      {initials || '?'}
    </span>
  );
};
