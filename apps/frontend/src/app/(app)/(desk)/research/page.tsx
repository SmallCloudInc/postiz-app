export const dynamic = 'force-dynamic';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { DeskResearch } from '@gitroom/frontend/components/desk/research/desk.research';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Research`,
  description: '',
};
// DeskResearch reads ?date= (useSearchParams)
export default async function Index() {
  return (
    <Suspense>
      <DeskResearch />
    </Suspense>
  );
}
