export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { DeskSettings } from '@gitroom/frontend/components/desk/settings/desk.settings';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Settings`,
  description: '',
};
export default async function Index() {
  return <DeskSettings />;
}
