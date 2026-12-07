export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { DeskIdeas } from '@gitroom/frontend/components/desk/ideas/desk.ideas';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Ideas`,
  description: '',
};
export default async function Index() {
  return <DeskIdeas />;
}
