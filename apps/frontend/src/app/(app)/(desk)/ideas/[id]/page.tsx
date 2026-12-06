export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { DeskIdea } from '@gitroom/frontend/components/desk/ideas/desk.idea';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Idea`,
  description: '',
};
export default async function Index({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // a new idea starts with its own state
  return <DeskIdea key={id} id={id} />;
}
