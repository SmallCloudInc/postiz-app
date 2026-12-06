'use client';

import { FC, ReactNode, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { ContextWrapper } from '@gitroom/frontend/components/layout/user.context';
import { Toaster } from '@gitroom/react/toaster/toaster';
import { setUserTimezone } from '@gitroom/frontend/components/layout/set.timezone';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { setSentryUser } from '@gitroom/react/sentry/initialize.sentry.client';
import { jakartaSans } from '@gitroom/frontend/fonts/plus-jakarta-sans/plus.jakarta.sans.font';
import { DeskShortcutsProvider } from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';
import { DeskShell } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskToaster } from '@gitroom/frontend/components/desk/ui/toast';
import { DeskPublishToasts } from '@gitroom/frontend/components/desk/write/desk.write.publishing';

const useDeskUser = () => {
  const fetch = useFetch();
  const load = useCallback(async (path: string) => {
    return await (await fetch(path)).json();
  }, []);
  return useSWR('/user/self', load, {
    onSuccess: (data) => setUserTimezone(data?.timezoneName),
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    refreshWhenOffline: false,
    refreshWhenHidden: false,
  });
};

// The desk: same session and /user/self as the classic UI, but none of its
// menu, Mantine or CopilotKit. Signed-out visitors never get here; the
// proxy sends them to /auth first. Payment checks, impersonation and the
// other account banners stay in the classic UI.
export const DeskLayout: FC<{ children: ReactNode }> = ({ children }) => {
  const router = useRouter();
  const { billingEnabled, isGeneral } = useVariables();
  const { data: user } = useDeskUser();
  // A free account on a billed instance gets the classic paywall, as it
  // would on any classic page.
  const needsBilling = user?.tier === 'FREE' && isGeneral && billingEnabled;

  useEffect(() => {
    setSentryUser(
      user ? { id: user.id, email: user.email, orgId: user.orgId } : null
    );
  }, [user]);

  useEffect(() => {
    if (needsBilling) {
      router.replace('/launches');
    }
  }, [needsBilling, router]);

  return (
    <div className={`desk ${jakartaSans.className}`}>
      {!!user && !needsBilling && (
        <ContextWrapper user={user}>
          <DeskShortcutsProvider>
            {/* shared components (uploads, media) still raise the shared toast */}
            <Toaster />
            <DeskToaster>
              <DeskPublishToasts />
            </DeskToaster>
            <DeskShell>{children}</DeskShell>
          </DeskShortcutsProvider>
        </ContextWrapper>
      )}
    </div>
  );
};
