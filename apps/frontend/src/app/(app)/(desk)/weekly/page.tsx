export const dynamic = 'force-dynamic';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { DeskWeekly } from '@gitroom/frontend/components/desk/weekly/desk.weekly';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Weekly`,
  description: '',
};
// DeskWeekly reads ?week= (useSearchParams)
export default async function Index() {
  return (
    <Suspense>
      <DeskWeekly />
    </Suspense>
  );
}
