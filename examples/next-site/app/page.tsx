import { PageShell } from './page-shell';

export default function Home() {
  return (
    <PageShell title="Example Gazette">
      <p>This is a demonstration publisher. Every advertisement on the page is served by your local Longroad server through this site’s own domain.</p>
      <p>Add <code>?longroad_audit=1</code> to the address to see the zone names.</p>
    </PageShell>
  );
}
