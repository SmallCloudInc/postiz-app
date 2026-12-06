export const dynamic = 'force-dynamic';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { DeskWrite } from '@gitroom/frontend/components/desk/write/desk.write';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Write`,
  description: '',
};
// DeskWrite reads ?draft=, ?research= and ?media= (useSearchParams)
export default async function Index() {
  return (
    <Suspense>
      <DeskWrite />
    </Suspense>
  );
}
