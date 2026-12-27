import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { get, run } from './db';
import { checkPassword, hashPassword, sign, verify } from './tokens';

const COOKIE = 'lr_session';
const LIFETIME = 7 * 86_400_000;

export interface User {
  id: number;
  email: string;
  role: 'admin' | 'viewer';
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  const session = token ? verify<{ uid: number; exp: number }>(token, 'session') : null;
  if (!session || session.exp < Date.now()) return null;
  // Looked up every time so removing a user ends their access at once.
  return get<User>('SELECT id, email, role FROM users WHERE id = ?', session.uid) ?? null;
}

export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect('/login');
}

export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== 'admin') throw new Error('Your account is read only');
  return user;
}

export function addUser(email: string, password: string, role: User['role']) {
  if (password.length < 10) throw new Error('Passwords need at least 10 characters');
  run(
    'INSERT INTO users (email, password, role, created_at) VALUES (?, ?, ?, ?)',
    email.trim().toLowerCase(),
    hashPassword(password),
    role,
    new Date().toISOString(),
  );
}

export async function signIn(email: string, password: string): Promise<boolean> {
  // The first account comes from the environment, so an unconfigured server cannot be claimed by a stranger.
  const { LONGROAD_ADMIN_EMAIL, LONGROAD_ADMIN_PASSWORD } = process.env;
  if (LONGROAD_ADMIN_EMAIL && LONGROAD_ADMIN_PASSWORD && !get('SELECT 1 FROM users')) {
    addUser(LONGROAD_ADMIN_EMAIL, LONGROAD_ADMIN_PASSWORD, 'admin');
  }
  const user = get<{ id: number; password: string }>('SELECT id, password FROM users WHERE email = ?', email.trim().toLowerCase());
  if (!user || !checkPassword(password, user.password)) return false;
  (await cookies()).set(COOKIE, sign({ uid: user.id, exp: Date.now() + LIFETIME }, 'session'), {
    httpOnly: true,
    sameSite: 'lax',
    // Secure behind any TLS proxy, so one container can serve several hostnames.
    secure: (await headers()).get('x-forwarded-proto') === 'https' || !!process.env.LONGROAD_PUBLIC_URL?.startsWith('https:'),
    path: '/',
    maxAge: LIFETIME / 1000,
  });
  return true;
}

export async function signOut() {
  (await cookies()).delete(COOKIE);
}
