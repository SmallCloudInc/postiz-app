export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { DeskPlaceholder } from '@gitroom/frontend/components/desk/desk.placeholder';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Research`,
  description: '',
};
export default async function Index() {
  return <DeskPlaceholder page="research" />;
}
