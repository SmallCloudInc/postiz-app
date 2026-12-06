export const dynamic = 'force-dynamic';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { DeskInsights } from '@gitroom/frontend/components/desk/insights/desk.insights';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Insights`,
  description: '',
};
// DeskInsights reads ?from= and ?to= (useSearchParams)
export default async function Index() {
  return (
    <Suspense>
      <DeskInsights />
    </Suspense>
  );
}
