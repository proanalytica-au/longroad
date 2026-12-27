import { redirect } from 'next/navigation';
import { get } from '@/lib/db';
import { rateLimit } from '@/lib/request';
import { signIn } from '@/lib/session';
import { headers } from 'next/headers';

export const dynamic = 'force-dynamic';

async function login(form: FormData) {
  'use server';
  const h = await headers();
  const ip = h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? 'local';
  const email = String(form.get('email') ?? '');
  // Limited per address and per account, so a forged forwarding header does not help.
  if (!rateLimit(`login:${ip}`, 10, 300_000) || !rateLimit(`login:${email.toLowerCase()}`, 10, 300_000)) redirect('/login?error=wait');
  if (!(await signIn(email, String(form.get('password') ?? '')))) redirect('/login?error=wrong');
  redirect('/');
}

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const unconfigured = !get('SELECT 1 FROM users') && !(process.env.LONGROAD_ADMIN_EMAIL && process.env.LONGROAD_ADMIN_PASSWORD);
  return (
    <main className="center">
      <h1>Longroad</h1>
      {unconfigured && (
        <p className="error">No account exists yet. Set LONGROAD_ADMIN_EMAIL and LONGROAD_ADMIN_PASSWORD, then restart.</p>
      )}
      {error && <p className="error">{error === 'wait' ? 'Too many attempts. Try again in a few minutes.' : 'Wrong email or password.'}</p>}
      <form action={login}>
        <input type="email" name="email" placeholder="Email" autoComplete="username" required />
        <input type="password" name="password" placeholder="Password" autoComplete="current-password" required />
        <button type="submit">Sign in</button>
      </form>
    </main>
  );
}
