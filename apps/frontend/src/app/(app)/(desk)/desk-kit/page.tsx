export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DeskKit } from '@gitroom/frontend/components/desk/desk.kit';
export const metadata: Metadata = {
  title: 'Desk kit',
  description: '',
};
// Development only: a gallery of every desk component.
export default async function Index() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  return <DeskKit />;
}
