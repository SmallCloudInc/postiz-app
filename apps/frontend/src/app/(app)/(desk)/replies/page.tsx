export const dynamic = 'force-dynamic';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { DeskReplies } from '@gitroom/frontend/components/desk/replies/desk.replies';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Replies`,
  description: '',
};
// DeskReplies reads ?date= (useSearchParams)
export default async function Index() {
  return (
    <Suspense>
      <DeskReplies />
    </Suspense>
  );
}
