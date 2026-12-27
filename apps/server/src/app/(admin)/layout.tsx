import Link from 'next/link';
import type { ReactNode } from 'react';
import { RESOURCES, type ResourceName } from '@/lib/resources';
import { requireUser } from '@/lib/session';
import { logout } from './actions';

export const dynamic = 'force-dynamic';

const NAV: ResourceName[] = ['advertisers', 'advertisements', 'campaigns', 'zones', 'networks', 'report_schedules'];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return (
    <div className="shell">
      <nav>
        <strong>Longroad</strong>
        <Link href="/">Overview</Link>
        {NAV.map((r) => <Link key={r} href={`/${r}`}>{RESOURCES[r].title}</Link>)}
        <Link href="/reports">Reports</Link>
        <Link href="/settings">Settings</Link>
        <form action={logout}>
          <button className="secondary" type="submit" title={user.email}>Sign out</button>
        </form>
      </nav>
      <main>{children}</main>
    </div>
  );
}
