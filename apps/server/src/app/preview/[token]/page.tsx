import { notFound } from 'next/navigation';
import { get } from '@/lib/db';
import { readPreview } from '@/lib/delivery';

export const dynamic = 'force-dynamic';

const src = (url: string) => (url.startsWith('media/') ? `/api/ad/${url}` : url);

export default async function Preview({ params }: { params: Promise<{ token: string }> }) {
  const preview = readPreview((await params).token);
  const ad = preview && get('SELECT * FROM advertisements WHERE id = ?', preview.ad);
  if (!ad) notFound();
  return (
    <main className="wide">
      <h1>{ad.name}</h1>
      <p className="muted">Advertisement preview. Views and clicks here are not counted.</p>
      {ad.type === 'html' ? (
        <iframe title={ad.name} className="ad-preview" sandbox="allow-scripts allow-popups" width={ad.width ?? 728} height={ad.height ?? 250} srcDoc={ad.html ?? ''} />
      ) : ad.type === 'carousel' ? (
        JSON.parse(ad.slides ?? '[]').map((s: string) => <img key={s} className="ad-preview" src={s} alt="" />)
      ) : ad.type === 'video' ? (
        <video className="ad-preview" src={ad.video_url ?? ''} poster={ad.image_url ? src(ad.image_url) : undefined} controls muted />
      ) : (
        <a href={ad.click_url ?? undefined} target="_blank" rel="noreferrer">
          {ad.image_url && <img className="ad-preview" src={src(ad.image_url)} alt={ad.alt ?? ''} />}
          {ad.type === 'native' && (<><h2>{ad.headline}</h2><p>{ad.body}</p><strong>{ad.cta}</strong></>)}
        </a>
      )}
    </main>
  );
}
