export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { DeskMediaLibrary } from '@gitroom/frontend/components/desk/media/desk.media.library';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Media`,
  description: '',
};
export default async function Index() {
  return <DeskMediaLibrary />;
}
