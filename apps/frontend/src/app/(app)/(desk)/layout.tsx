import '../../desk.scss';
import { ReactNode } from 'react';
import { DeskLayout } from '@gitroom/frontend/components/desk/desk.layout';

// The desk route group (SMA-76): its own layout and component tree beside
// the classic UI, on the same origin and session.
export default function Layout({ children }: { children: ReactNode }) {
  return <DeskLayout>{children}</DeskLayout>;
}
