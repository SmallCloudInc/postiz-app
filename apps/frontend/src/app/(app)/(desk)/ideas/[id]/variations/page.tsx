export const dynamic = 'force-dynamic';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { DeskIdeaVariations } from '@gitroom/frontend/components/desk/ideas/desk.idea.variations';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Variations`,
  description: '',
};
// DeskIdeaVariations reads ?view= (useSearchParams)
export default async function Index({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense>
      <DeskIdeaVariations key={id} id={id} />
    </Suspense>
  );
}
