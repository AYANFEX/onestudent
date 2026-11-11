import { Context, Next } from 'hono';
import { Env, AppVariables, User, Session } from '../types';

export async function hashToken(token: string): Promise<string> {
  const msgUint8 = new TextEncoder().encode(token);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const cookies: Record<string, string> = {};
  cookieHeader.split(';').forEach((cookie) => {
    const [name, ...rest] = cookie.split('=');
    if (name) {
      cookies[name.trim()] = rest.join('=').trim();
    }
  });
  return cookies;
}

export async function sessionMiddleware(c: Context<{ Bindings: Env; Variables: AppVariables }>, next: Next) {
  c.set('user', null);
  c.set('session', null);

  const cookieHeader = c.req.header('Cookie');
  const cookies = parseCookies(cookieHeader);
  const sessionToken = cookies['session'];

  if (!sessionToken) {
    await next();
    return;
  }

  const hashedId = await hashToken(sessionToken);
  const now = Math.floor(Date.now() / 1000);

  try {
    const row = await c.env.DB.prepare(
      `SELECT 
        s.id AS session_id, s.user_id, s.expires_at, s.created_at AS session_created_at,
        u.id AS user_id, u.google_id, u.email, u.name, u.avatar_url, u.role, u.status, u.created_at AS user_created_at
       FROM sessions s
       JOIN users u ON s.user_id = u.id
       WHERE s.id = ?`
    )
      .bind(hashedId)
      .first<{
        session_id: string;
        user_id: string;
        expires_at: number;
        session_created_at: number;
        google_id: string;
        email: string;
        name: string;
        avatar_url: string | null;
        role: 'user' | 'admin';
        status: 'active' | 'banned';
        user_created_at: number;
      }>();

    if (row && row.expires_at > now && row.status === 'active') {
      const user: User = {
        id: row.user_id,
        google_id: row.google_id,
        email: row.email,
        name: row.name,
        avatar_url: row.avatar_url,
        role: row.role,
        status: row.status,
        created_at: row.user_created_at,
      };

      const session: Session = {
        id: row.session_id,
        user_id: row.user_id,
        expires_at: row.expires_at,
        created_at: row.session_created_at,
      };

      c.set('user', user);
      c.set('session', session);
    }
  } catch (err) {
    console.error('Session middleware error:', err);
  }

  await next();
}
