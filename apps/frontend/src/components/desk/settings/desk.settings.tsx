'use client';

import { FC, ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { useDeskShell } from '@gitroom/frontend/components/desk/desk.shell.context';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskBadge } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskKbd } from '@gitroom/frontend/components/desk/ui/kbd';
import { DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { DESK_SETTINGS_PATH } from '@gitroom/frontend/components/desk/desk.rail';
import {
  DeskChannel,
  DeskConnectDialog,
  useDeskConnect,
} from '@gitroom/frontend/components/desk/settings/desk.connect';

const Section: FC<{
  title: string;
  action?: ReactNode;
  children: ReactNode;
}> = ({ title, action, children }) => (
  <section aria-label={title} className="flex flex-col gap-[8px]">
    <div className="flex items-center gap-[8px] min-h-[28px] px-[4px]">
      <h2 className="text-[16px] font-[700] text-desk-text">{title}</h2>
      {action && <div className="ms-auto">{action}</div>}
    </div>
    <div className="flex flex-col rounded-[12px] bg-desk-bg shadow-[0_0_0_1px_var(--desk-border)] divide-y divide-desk-border">
      {children}
    </div>
  </section>
);

const Row: FC<{
  leading?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
}> = ({ leading, title, description, trailing }) => (
  <div className="flex items-center gap-[12px] px-[16px] py-[12px] min-h-[60px]">
    {leading && <span className="flex shrink-0">{leading}</span>}
    <span className="flex-1 min-w-0 flex flex-col">
      <span className="text-[14px] font-[600] text-desk-text truncate">
        {title}
      </span>
      {description && (
        <span className="text-[13px] font-[500] text-desk-muted truncate">
          {description}
        </span>
      )}
    </span>
    {trailing && (
      <span className="shrink-0 flex items-center gap-[8px]">{trailing}</span>
    )}
  </div>
);

const ChannelStatus: FC<{ channel: DeskChannel }> = ({ channel }) => {
  const t = useT();
  if (channel.disabled) {
    return <DeskBadge>{t('desk_channel_disabled', 'Disabled')}</DeskBadge>;
  }
  if (channel.refreshNeeded) {
    return (
      <DeskBadge tone="danger">
        {t('desk_channel_disconnected', 'Disconnected')}
      </DeskBadge>
    );
  }
  if (channel.inBetweenSteps) {
    return (
      <DeskBadge tone="warning">
        {t('desk_channel_setup', 'Setup not finished')}
      </DeskBadge>
    );
  }
  return (
    <DeskBadge tone="success">
      {t('desk_channel_connected', 'Connected')}
    </DeskBadge>
  );
};

// classic pages open in a new tab, so the desk stays where it was
const ClassicLink: FC<{
  href: string;
  label?: string;
  children: ReactNode;
}> = ({ href, label, children }) => (
  <Link
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={label}
    className="h-[28px] px-[10px] inline-flex items-center gap-[6px] rounded-[8px] text-[12px] font-[600] text-desk-text shadow-[inset_0_0_0_1px_var(--desk-border)] hover:bg-desk-surface"
  >
    {children}
    <DeskIcon name="external" size={12} />
  </Link>
);

const ChannelAction: FC<{ channel: DeskChannel }> = ({ channel }) => {
  const t = useT();
  const connect = useDeskConnect();
  const [pending, setPending] = useState(false);
  if (channel.disabled) {
    return null;
  }
  // a channel that still has to pick a page or an account finishes in the
  // classic flow, as the classic menu sends it there
  if (channel.inBetweenSteps) {
    return (
      <ClassicLink
        href={`/launches?added=${channel.identifier}&continue=${channel.id}`}
        label={t(
          'desk_finish_setup_channel',
          'Finish setting up {{name}} in Classic Postiz',
          { name: channel.name }
        )}
      >
        {t('desk_finish_setup', 'Finish setup')}
      </ClassicLink>
    );
  }
  // custom fields and the browser extension reconnect with classic dialogs
  if (channel.isCustomFields || channel.isChromeExtension) {
    return (
      <ClassicLink
        href="/launches"
        label={t(
          'desk_reconnect_channel_classic',
          'Reconnect {{name}} in Classic Postiz',
          { name: channel.name }
        )}
      >
        {t('desk_reconnect', 'Reconnect')}
      </ClassicLink>
    );
  }
  return (
    <DeskButton
      size="sm"
      variant={channel.refreshNeeded ? 'primary' : 'secondary'}
      loading={pending}
      aria-label={t('desk_reconnect_channel', 'Reconnect {{name}}', {
        name: channel.name,
      })}
      onClick={async () => {
        setPending(true);
        if (!(await connect(channel.identifier, channel.internalId))) {
          setPending(false);
        }
      }}
    >
      {t('desk_reconnect', 'Reconnect')}
    </DeskButton>
  );
};

const Channels: FC = () => {
  const t = useT();
  const { data, isLoading } = useIntegrationList();
  const [connectOpen, setConnectOpen] = useState(false);
  const channels = (data || []) as DeskChannel[];
  return (
    <>
      <Section
        title={t('desk_settings_channels', 'Channels')}
        action={
          <DeskButton size="sm" onClick={() => setConnectOpen(true)}>
            <DeskIcon name="plus" size={14} />
            {t('desk_connect_channel', 'Connect a channel')}
          </DeskButton>
        }
      >
        {isLoading && !channels.length && (
          <div className="px-[16px] py-[18px]">
            <DeskSkeleton lines={2} />
          </div>
        )}
        {!isLoading && !channels.length && (
          <Row
            title={t('desk_no_channels', 'No channel yet')}
            description={t(
              'desk_no_channels_description',
              'Connect a channel to start posting from the desk.'
            )}
          />
        )}
        {channels.map((channel) => (
          <Row
            key={channel.id}
            leading={
              <span className="relative flex">
                <DeskAvatar
                  name={channel.name}
                  src={
                    channel.picture && !channel.picture.includes('no-picture')
                      ? channel.picture
                      : null
                  }
                  size={32}
                />
                <img
                  src={`/icons/platforms/${channel.identifier}.png`}
                  alt={channel.identifier}
                  className="absolute -bottom-[2px] -end-[2px] w-[14px] h-[14px] rounded-[4px] shadow-[0_0_0_2px_var(--desk-bg)]"
                />
              </span>
            }
            title={channel.name}
            description={channel.display ? `@${channel.display}` : undefined}
            trailing={
              <>
                <ChannelStatus channel={channel} />
                <ChannelAction channel={channel} />
              </>
            }
          />
        ))}
      </Section>
      <DeskConnectDialog
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
      />
    </>
  );
};

const classicLinks = (t: ReturnType<typeof useT>) => [
  {
    href: '/settings',
    title: t('desk_classic_settings', 'Settings'),
    description: t(
      'desk_classic_settings_description',
      'Team, billing, webhooks and the API key'
    ),
  },
  {
    href: '/media',
    title: t('desk_classic_media', 'Media'),
    description: t(
      'desk_classic_media_description',
      'The classic media library'
    ),
  },
  {
    href: '/analytics',
    title: t('desk_classic_analytics', 'Analytics'),
    description: t(
      'desk_classic_analytics_description',
      'Platform analytics per channel'
    ),
  },
  {
    href: '/review',
    title: t('desk_classic_review', 'Review history'),
    description: t(
      'desk_classic_review_description',
      'The review board, day by day'
    ),
  },
  {
    href: '/launches',
    title: t('desk_classic_articles', 'Articles'),
    description: t(
      'desk_classic_articles_description',
      'Write an X article in the classic editor: Create Post, then Article'
    ),
  },
];

// Settings for the desk: channels (connect and reconnect), the theme,
// shortcut help, and links into the classic UI for everything else.
export const DeskSettings: FC = () => {
  const t = useT();
  const router = useRouter();
  const search = useSearchParams();
  const toast = useDeskToast();
  const { openShortcuts } = useDeskShell();

  // back from the OAuth callback: `msg` says how it went
  useEffect(() => {
    const msg = search.get('msg');
    if (!msg) {
      return;
    }
    if (search.get('added')) {
      toast.success(msg);
    } else {
      toast.warning(msg);
    }
    router.replace(DESK_SETTINGS_PATH);
  }, []);

  return (
    <DeskPage title={t('desk_nav_settings', 'Settings')}>
      <div className="flex flex-col gap-[28px] pt-[4px] pb-[48px]">
        <Channels />

        <Section title={t('desk_settings_appearance', 'Appearance')}>
          <Row
            title={t('desk_settings_theme', 'Theme')}
            description={t(
              'desk_settings_theme_description',
              'The desk is light for now. Dark mode comes later.'
            )}
            trailing={
              <DeskBadge tone="accent">
                {t('desk_settings_theme_light', 'Light')}
              </DeskBadge>
            }
          />
        </Section>

        <Section title={t('desk_settings_keyboard', 'Keyboard')}>
          <Row
            title={t('desk_shortcut_sheet', 'Keyboard shortcuts')}
            description={t(
              'desk_settings_shortcuts_description',
              'Every shortcut on the page you’re on.'
            )}
            trailing={
              <>
                <DeskKbd keys={['?']} />
                <DeskButton size="sm" onClick={openShortcuts}>
                  {t('desk_settings_show_shortcuts', 'Show all')}
                </DeskButton>
              </>
            }
          />
          <Row
            title={t('desk_shortcut_palette', 'Command palette')}
            description={t(
              'desk_settings_palette_description',
              'Jump to any page or action.'
            )}
            trailing={<DeskKbd keys={['mod', 'k']} />}
          />
        </Section>

        <Section title={t('desk_classic', 'Classic Postiz')}>
          {classicLinks(t).map((link) => (
            <Row
              key={link.href}
              title={link.title}
              description={link.description}
              trailing={
                <ClassicLink
                  href={link.href}
                  label={t(
                    'desk_open_classic',
                    'Open {{page}} in Classic Postiz',
                    { page: link.title }
                  )}
                >
                  {t('desk_open', 'Open')}
                </ClassicLink>
              }
            />
          ))}
        </Section>
      </div>
    </DeskPage>
  );
};
