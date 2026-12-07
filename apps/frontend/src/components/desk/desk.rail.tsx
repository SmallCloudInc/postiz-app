'use client';

import { FC, useCallback, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { usePathname } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import { DeskIcon, DeskIconName } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskTooltip } from '@gitroom/frontend/components/desk/ui/tooltip';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { useDeskShell } from '@gitroom/frontend/components/desk/desk.shell.context';

export interface DeskPageLink {
  href: string;
  label: string;
  icon: DeskIconName;
  // the letter after `g`
  keys: string;
  // one line for the command palette
  hint: string;
}

// The desk settings page. `/settings` belongs to the classic UI.
export const DESK_SETTINGS_PATH = '/write/settings';

// The desk pages, in rail order. `/media` and `/settings` belong to the
// classic UI, so the desk media library lives at `/library`.
export const useDeskPages = (): DeskPageLink[] => {
  const t = useT();
  return useMemo(
    () => [
      { href: '/write', label: t('desk_nav_write', 'Write'), icon: 'write', keys: 'w', hint: t('desk_hint_write', 'Draft a post or a thread') },
      { href: '/queue', label: t('desk_nav_queue', 'Queue'), icon: 'queue', keys: 'q', hint: t('desk_hint_queue', 'Up next and week grid') },
      { href: '/ideas', label: t('desk_nav_ideas', 'Ideas'), icon: 'ideas', keys: 'd', hint: t('desk_hint_ideas', 'Jot ideas and gather notes') },
      { href: '/research', label: t('desk_nav_research', 'Research'), icon: 'research', keys: 'r', hint: t('desk_hint_research', 'What people are talking about') },
      { href: '/replies', label: t('desk_nav_replies', 'Replies'), icon: 'replies', keys: 'p', hint: t('desk_hint_replies', 'Mentions worth answering') },
      { href: '/weekly', label: t('desk_nav_weekly', 'Weekly'), icon: 'weekly', keys: 'k', hint: t('desk_hint_weekly', 'This week’s plan and last week’s recap') },
      { href: '/library', label: t('desk_nav_media', 'Media'), icon: 'media', keys: 'm', hint: t('desk_hint_media', 'Uploaded and generated media') },
      { href: '/insights', label: t('desk_nav_insights', 'Insights'), icon: 'insights', keys: 'i', hint: t('desk_hint_insights', 'Stats for posts and replies') },
    ],
    [t]
  );
};

// The id of the growth desk's channel, null when it isn't set up.
export const useDeskChannelId = () => {
  const fetch = useFetch();
  const load = useCallback(
    async (path: string) => (await (await fetch(path)).json()).integrationId,
    [fetch]
  );
  return useSWR<string | null>('/compose/channel', load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
  });
};

// The growth desk's channel, the account the desk posts as. With no desk
// channel set up, the signed-in user, so the row never shows some other
// channel.
const DeskAccount: FC<{ collapsed: boolean }> = ({ collapsed }) => {
  const t = useT();
  const user = useUser();
  const { data: channelId, isLoading } = useDeskChannelId();
  const { data: integrations, isLoading: integrationsLoading } =
    useIntegrationList();
  const channel = channelId
    ? (integrations || []).find((i: { id: string }) => i.id === channelId)
    : undefined;
  // wait for both lists rather than flash the fallback
  if (isLoading || (channelId && integrationsLoading)) {
    return null;
  }
  const name = channel?.name || user?.name || user?.email || '';
  const handle = channel
    ? channel.display
      ? `@${channel.display}`
      : ''
    : t('desk_no_channel', 'No desk channel');
  if (!name) {
    return null;
  }
  return (
    <div
      className={clsx(
        'flex items-center gap-[8px] mt-[8px] pt-[10px] pb-[2px] border-t border-desk-border',
        collapsed ? 'justify-center w-full' : 'px-[8px]'
      )}
    >
      <DeskAvatar
        name={name}
        src={channel?.picture && !channel.picture.includes('no-picture') ? channel.picture : null}
        size={26}
      />
      {!collapsed && (
        <>
          <div className="min-w-0 flex-1 flex flex-col">
            <span className="text-[13px] font-[700] text-desk-text truncate">{name}</span>
            {!!handle && (
              <span className="text-[12px] font-[500] text-desk-muted truncate">{handle}</span>
            )}
          </div>
          {!!channel?.identifier && (
            <img
              src={`/icons/platforms/${channel.identifier}.png`}
              alt={channel.identifier}
              className="w-[16px] h-[16px] rounded-[4px] shrink-0"
            />
          )}
        </>
      )}
    </div>
  );
};

// Days in a row with a post, from the same `streakSince` the classic UI uses.
const DeskStreak: FC = () => {
  const t = useT();
  const user = useUser();
  const days = useMemo(() => {
    if (!user?.streakSince) {
      return 0;
    }
    const diff = Date.now() - new Date(user.streakSince).getTime();
    return Math.max(1, Math.floor(diff / (1000 * 60 * 60 * 24)) + 1);
  }, [user?.streakSince]);
  if (!days) {
    return null;
  }
  return (
    <span className="px-[7px] py-[1px] rounded-full bg-desk-subtle text-desk-muted text-[12px] font-[700] whitespace-nowrap">
      {t('desk_streak', '{{count}} day streak', { count: days })}
    </span>
  );
};

const NavLink: FC<{
  href: string;
  label: string;
  icon: DeskIconName;
  collapsed: boolean;
  active?: boolean;
  external?: boolean;
}> = ({ href, label, icon, collapsed, active, external }) => {
  const link = (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? label : undefined}
      className={clsx(
        'h-[32px] flex items-center gap-[10px] rounded-[8px] text-[14px] transition-colors',
        collapsed ? 'w-[36px] justify-center' : 'px-[10px]',
        active
          ? 'bg-desk-subtle text-desk-text font-[700]'
          : 'text-desk-muted font-[600] hover:text-desk-text hover:bg-desk-subtle'
      )}
    >
      <DeskIcon name={icon} />
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
      {!collapsed && external && <DeskIcon name="external" size={12} />}
    </Link>
  );
  return collapsed ? (
    <DeskTooltip content={label} side="bottom" describe={false}>
      {link}
    </DeskTooltip>
  ) : (
    link
  );
};

export const DeskRail: FC = () => {
  const t = useT();
  const pathname = usePathname();
  const pages = useDeskPages();
  const {
    railCollapsed,
    toggleRail,
    mobileRailOpen,
    setMobileRailOpen,
    openPalette,
    openShortcuts,
    setRailSlot,
  } = useDeskShell();
  const nav = useRef<HTMLElement>(null);

  // the mobile drawer takes focus when it opens
  useEffect(() => {
    if (mobileRailOpen) {
      nav.current?.querySelector<HTMLElement>('a, button')?.focus();
    }
  }, [mobileRailOpen]);
  // the mobile drawer always shows labels
  const collapsed = railCollapsed && !mobileRailOpen;

  return (
    <nav
      ref={nav}
      id="desk-rail"
      aria-label={t('desk_main_navigation', 'Main navigation')}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && mobileRailOpen) {
          setMobileRailOpen(false);
        }
      }}
      className={clsx(
        'shrink-0 h-full flex-col gap-[2px] bg-desk-surface border-e border-desk-border py-[12px] transition-[width]',
        collapsed ? 'w-[56px] px-[10px] items-center' : 'w-[var(--desk-rail)] px-[10px]',
        mobileRailOpen ? 'flex fixed inset-y-0 start-0 z-[41] shadow-[var(--desk-shadow-lg)]' : 'hidden md:flex'
      )}
    >
      <div
        className={clsx(
          'flex items-center pb-[10px]',
          collapsed ? 'flex-col gap-[6px]' : 'ps-[6px] gap-[2px]'
        )}
      >
        <span
          aria-hidden="true"
          className="w-[22px] h-[22px] rounded-[6px] bg-desk-text text-desk-bg text-[12px] font-[700] inline-flex items-center justify-center"
        >
          P
        </span>
        <div className={clsx('flex', collapsed ? 'flex-col' : 'ms-auto')}>
          <DeskIconButton
            size="sm"
            icon="research"
            label={t('desk_search_jump', 'Search or jump to')}
            onClick={openPalette}
          />
          {!collapsed && (
            <Link
              href="/write"
              aria-label={t('desk_new_draft', 'New draft')}
              className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-[8px] text-desk-muted hover:text-desk-text hover:bg-desk-subtle"
            >
              <DeskIcon name="write" />
            </Link>
          )}
          <DeskIconButton
            size="sm"
            icon="collapse"
            label={
              collapsed
                ? t('desk_expand_rail', 'Expand the rail')
                : t('desk_collapse_rail', 'Collapse the rail')
            }
            aria-expanded={!collapsed}
            onClick={toggleRail}
            className="hidden md:inline-flex"
          />
        </div>
      </div>

      <ul className="flex flex-col gap-[2px]">
        {pages.map((page) => (
          <li key={page.href}>
            <NavLink
              {...page}
              collapsed={collapsed}
              active={
                (pathname === page.href || pathname.startsWith(`${page.href}/`)) &&
                pathname !== DESK_SETTINGS_PATH
              }
            />
          </li>
        ))}
      </ul>

      <DeskAccount collapsed={collapsed} />
      {!collapsed && <div ref={setRailSlot} className="flex flex-col min-h-0 overflow-y-auto" />}

      <div className={clsx('mt-auto flex flex-col gap-[2px] pt-[8px]', collapsed && 'items-center')}>
        <NavLink
          href={DESK_SETTINGS_PATH}
          label={t('desk_nav_settings', 'Settings')}
          icon="settings"
          collapsed={collapsed}
          active={pathname === DESK_SETTINGS_PATH}
        />
        <div
          className={clsx(
            'flex items-center pt-[4px]',
            collapsed ? 'flex-col gap-[4px]' : 'ps-[10px] pe-[2px] gap-[2px]'
          )}
        >
          {collapsed ? (
            <DeskTooltip content={t('desk_classic', 'Classic Postiz')} describe={false}>
              <Link
                href="/launches"
                aria-label={t('desk_classic', 'Classic Postiz')}
                className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-[8px] text-desk-muted hover:text-desk-text hover:bg-desk-subtle"
              >
                <DeskIcon name="external" />
              </Link>
            </DeskTooltip>
          ) : (
            <Link
              href="/launches"
              className="flex items-center gap-[4px] text-[12px] font-[600] text-desk-muted hover:text-desk-text whitespace-nowrap"
            >
              {t('desk_classic', 'Classic Postiz')}
              <DeskIcon name="external" size={12} />
            </Link>
          )}
          <div className={clsx('flex items-center gap-[4px]', collapsed ? 'flex-col' : 'ms-auto')}>
            {!collapsed && <DeskStreak />}
            <DeskIconButton
              size="sm"
              icon="help"
              label={t('desk_shortcut_sheet', 'Keyboard shortcuts')}
              onClick={openShortcuts}
              className={collapsed ? undefined : '!w-[22px] !h-[22px]'}
            />
          </div>
        </div>
      </div>
    </nav>
  );
};
