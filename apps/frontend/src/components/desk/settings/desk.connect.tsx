'use client';

import { FC, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { DESK_SETTINGS_PATH } from '@gitroom/frontend/components/desk/desk.rail';

export interface DeskChannel {
  id: string;
  name: string;
  identifier: string;
  internalId: string;
  picture?: string;
  display?: string;
  disabled?: boolean;
  refreshNeeded?: boolean;
  inBetweenSteps?: boolean;
  isCustomFields?: boolean;
  isChromeExtension?: boolean;
}

interface DeskProvider {
  identifier: string;
  name: string;
  isExternal: boolean;
  isWeb3: boolean;
  isChromeExtension?: boolean;
  customFields?: unknown[];
}

// The classic add-channel flow, started from the desk: the same
// GET /integrations/social/:identifier (with `refresh` to reconnect) and the
// same OAuth callback page, which sends the user back to the desk settings
// (the `redirectUrl`). Resolves to true when the page is leaving for the
// platform's sign-in.
export const useDeskConnect = () => {
  const fetch = useFetch();
  const toast = useDeskToast();
  const t = useT();
  return useCallback(
    async (identifier: string, refresh?: string): Promise<boolean> => {
      const params = new URLSearchParams({
        redirectUrl: `${window.location.origin}${DESK_SETTINGS_PATH}`,
        ...(refresh ? { refresh } : {}),
      });
      const response = await fetch(
        `/integrations/social/${identifier}?${params.toString()}`
      ).catch(() => null);
      // no subscription: the shared fetch handles it, as in the classic flow
      if (response?.status === 402) {
        return false;
      }
      const { url, err }: { url?: string; err?: boolean } = response?.ok
        ? await response.json()
        : { err: true };
      if (err || !url) {
        toast.warning(
          t(
            'could_not_connect_to_platform',
            'Could not connect to the platform'
          )
        );
        return false;
      }
      window.location.href = url;
      return true;
    },
    [fetch, toast, t]
  );
};

const useDeskProviders = (open: boolean) => {
  const fetch = useFetch();
  const load = useCallback(async (path: string) => {
    return (await (await fetch(path)).json()).social as DeskProvider[];
  }, []);
  return useSWR(open ? '/integrations' : null, load, {
    revalidateOnFocus: false,
  });
};

// Channels that connect with a plain OAuth redirect. The others (an
// instance URL, custom fields, web3, the browser extension) need the
// classic dialogs, so they connect in Classic Postiz.
const connectsFromDesk = (p: DeskProvider) =>
  !p.isExternal && !p.isWeb3 && !p.isChromeExtension && !p.customFields;

export const DeskConnectDialog: FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const t = useT();
  const connect = useDeskConnect();
  const { data, isLoading } = useDeskProviders(open);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<string | null>(null);

  // a new search each time it opens
  useEffect(() => {
    if (open) {
      setQuery('');
    }
  }, [open]);

  const providers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data || [])
      .filter(connectsFromDesk)
      .filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [data, query]);

  const start = async (identifier: string) => {
    setPending(identifier);
    if (!(await connect(identifier))) {
      setPending(null);
    }
  };

  return (
    <DeskDialog
      open={open}
      onClose={onClose}
      title={t('desk_connect_channel', 'Connect a channel')}
      description={t(
        'desk_connect_channel_description',
        'You’ll sign in on the platform, then come back here.'
      )}
      width={520}
    >
      <div className="flex flex-col gap-[12px]">
        <DeskInput
          aria-label={t('desk_connect_search', 'Search platforms')}
          placeholder={t('desk_connect_search', 'Search platforms')}
          leading={<DeskIcon name="research" size={14} />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-desk-autofocus=""
        />
        <ul className="grid grid-cols-2 gap-[4px] max-h-[320px] overflow-y-auto -mx-[4px] px-[4px]">
          {isLoading &&
            Array.from({ length: 6 }).map((_, i) => (
              <li key={i}>
                <DeskSkeleton className="h-[40px] justify-center px-[10px]" />
              </li>
            ))}
          {providers.map((p) => (
            <li key={p.identifier}>
              <button
                type="button"
                disabled={!!pending}
                aria-busy={pending === p.identifier || undefined}
                onClick={() => start(p.identifier)}
                className="w-full h-[40px] flex items-center gap-[10px] px-[10px] rounded-[8px] text-start text-[14px] font-[600] text-desk-text hover:bg-desk-surface disabled:opacity-45"
              >
                <img
                  src={`/icons/platforms/${p.identifier}.png`}
                  alt=""
                  className="w-[20px] h-[20px] rounded-[5px] shrink-0"
                />
                <span className="flex-1 truncate">{p.name}</span>
              </button>
            </li>
          ))}
          {!isLoading && !providers.length && (
            <li className="col-span-2 py-[16px] text-center text-[13px] font-[500] text-desk-muted">
              {t('desk_connect_none', 'No platform matches “{{query}}”.', {
                query,
              })}
            </li>
          )}
        </ul>
        <p className="text-[13px] font-[500] text-desk-muted">
          {t(
            'desk_connect_classic_hint',
            'Channels that need an instance URL, an API key or the browser extension connect in'
          )}{' '}
          <Link
            href="/launches"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-[2px] font-[700] text-desk-accent hover:underline"
          >
            {t('desk_classic', 'Classic Postiz')}
            <DeskIcon name="external" size={12} />
          </Link>
        </p>
      </div>
    </DeskDialog>
  );
};
