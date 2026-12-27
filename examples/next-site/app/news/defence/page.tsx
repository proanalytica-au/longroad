import { AdKeywords } from '@longroad/next';
import { PageShell } from '../../page-shell';

export default function Defence() {
  return (
    <PageShell title="Defence news">
      <AdKeywords keywords={['shipbuilding']} />
      <p>Moving between pages fetches a new set of advertisements without reloading.</p>
    </PageShell>
  );
}
