export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { ReviewBoard } from '@gitroom/frontend/components/review/review.board';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Review`,
  description: '',
};
export default async function Index() {
  return <ReviewBoard />;
}
