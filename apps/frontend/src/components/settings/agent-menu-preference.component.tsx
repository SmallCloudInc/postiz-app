'use client';

import React, { useCallback } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import useSWR from 'swr';
import { Slider } from '@gitroom/react/form/slider';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useUser } from '@gitroom/frontend/components/layout/user.context';

interface AgentMenuPreferenceResponse {
  showAgentMenu: boolean;
}

export const useAgentMenuPreference = () => {
  const fetch = useFetch();

  const load = useCallback(async () => {
    return (await fetch('/settings/agent-menu')).json();
  }, []);

  return useSWR<AgentMenuPreferenceResponse>('agent-menu-preference', load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    revalidateOnMount: true,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
  });
};

const AgentMenuPreferenceComponent = () => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const user = useUser();
  const { data, isLoading, mutate } = useAgentMenuPreference();

  const handleChange = useCallback(
    async (value: 'on' | 'off') => {
      const showAgentMenu = value === 'on';

      // Update the sidebar immediately; it reads the same SWR key
      mutate({ showAgentMenu }, { revalidate: false });

      const response = await fetch('/settings/agent-menu', {
        method: 'POST',
        body: JSON.stringify({ showAgentMenu }),
      });

      if (!response.ok) {
        mutate();
        toaster.show(
          t('settings_update_failed', 'Could not update settings'),
          'warning'
        );
        return;
      }

      toaster.show(t('settings_updated', 'Settings updated'), 'success');
    },
    [fetch, mutate, toaster, t]
  );

  if (user?.role === 'USER') {
    return null;
  }

  if (isLoading) {
    return (
      <div className="my-[16px] mt-[16px] bg-sixth border-fifth border rounded-[4px] p-[24px]">
        <div className="animate-pulse">{t('loading', 'Loading...')}</div>
      </div>
    );
  }

  return (
    <div className="my-[16px] mt-[16px] bg-sixth border-fifth border rounded-[4px] p-[24px] flex flex-col gap-[24px]">
      <div className="mt-[4px]">{t('navigation', 'Navigation')}</div>
      <div className="flex items-center justify-between">
        <div className="flex flex-col">
          <div className="text-[14px]">
            {t('show_agent_menu', 'Show Agent menu')}
          </div>
          <div className="text-[12px] text-customColor18">
            {t(
              'show_agent_menu_description',
              'Show the Agent item in the sidebar for everyone in this organization.'
            )}
          </div>
        </div>
        <Slider
          value={data?.showAgentMenu ? 'on' : 'off'}
          onChange={handleChange}
          fill={true}
        />
      </div>
    </div>
  );
};

export default AgentMenuPreferenceComponent;
