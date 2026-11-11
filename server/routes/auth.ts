import { Hono } from 'hono';
import { Env, AppVariables, User } from '../types';
import { requireAuth } from '../middleware/requireAuth';
import { parseCookies, hashToken } from '../middleware/session';

const auth = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function base64UrlEncode(arrayBuffer: ArrayBuffer): string {
  const bytes = new Uint8Array(arrayBuffer);
  let string = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    string += String.fromCharCode(bytes[i]);
  }
  return btoa(string)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function generatePkce() {
  const verifierBytes = new Uint8Array(32);
  crypto.getRandomValues(verifierBytes);
  const codeVerifier = base64UrlEncode(verifierBytes.buffer);

  const encoder = new TextEncoder();
  const data = encoder.encode(codeVerifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const codeChallenge = base64UrlEncode(digest);

  return { codeVerifier, codeChallenge };
}

auth.get('/google', async (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;
  const appOrigin = c.env.APP_ORIGIN || 'http://localhost:5173';
  const redirectUri = `${appOrigin}/api/auth/callback`;

  if (!clientId) {
    return c.json({ error: { code: 'INTERNAL', message: 'Google Client ID is not configured' } }, 500);
  }

  const state = crypto.randomUUID();
  const { codeVerifier, codeChallenge } = await generatePkce();

  const oauthTx = JSON.stringify({ state, codeVerifier });

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  // Set short-lived oauth_tx cookie
  const headers = new Headers();
  headers.append('Location', authUrl.toString());
  headers.append(
    'Set-Cookie',
    `oauth_tx=${encodeURIComponent(oauthTx)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`
  );

  return new Response(null, { status: 302, headers });
});

auth.get('/callback', async (c) => {
  const code = c.req.query('code');
  const state = c.req.query('state');
  const cookieHeader = c.req.header('Cookie');
  const cookies = parseCookies(cookieHeader);

  const oauthTxRaw = cookies['oauth_tx'];
  if (!oauthTxRaw || !code || !state) {
    return c.json({ error: { code: 'VALIDATION', message: 'Invalid OAuth state or missing parameters' } }, 400);
  }

  let oauthTx: { state: string; codeVerifier: string };
  try {
    oauthTx = JSON.parse(decodeURIComponent(oauthTxRaw));
  } catch {
    return c.json({ error: { code: 'VALIDATION', message: 'Corrupted OAuth transaction session' } }, 400);
  }

  if (oauthTx.state !== state) {
    return c.json({ error: { code: 'FORBIDDEN', message: 'OAuth state mismatch' } }, 403);
  }

  const clientId = c.env.GOOGLE_CLIENT_ID;
  const clientSecret = c.env.GOOGLE_CLIENT_SECRET;
  const appOrigin = c.env.APP_ORIGIN || 'http://localhost:5173';
  const redirectUri = `${appOrigin}/api/auth/callback`;

  // Token exchange
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: oauthTx.codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    console.error('Google token exchange failed:', tokenRes.status, errText);
    return c.json({ error: { code: 'UPSTREAM_AI', message: 'Failed to exchange authorization code with Google' } }, 502);
  }

  const tokenData = (await tokenRes.json()) as { access_token: string; id_token: string };

  // Fetch user info
  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userRes.ok) {
    return c.json({ error: { code: 'UPSTREAM_AI', message: 'Failed to fetch user profile from Google' } }, 502);
  }

  const googleUser = (await userRes.json()) as {
    sub: string;
    email: string;
    name: string;
    picture?: string;
  };

  // Determine role based on ADMIN_EMAILS
  const adminEmails = (c.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const isAdmin = adminEmails.includes(googleUser.email.toLowerCase());
  const role = isAdmin ? 'admin' : 'user';

  // Check existing user in DB
  const existingUser = await c.env.DB.prepare(`SELECT id, status, role FROM users WHERE google_id = ?`)
    .bind(googleUser.sub)
    .first<{ id: string; status: 'active' | 'banned'; role: 'user' | 'admin' }>();

  if (existingUser && existingUser.status === 'banned') {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Your account has been banned.' } }, 403);
  }

  const userId = existingUser ? existingUser.id : crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);

  if (existingUser) {
    // Preserve or upgrade role
    const finalRole = existingUser.role === 'admin' || isAdmin ? 'admin' : 'user';
    await c.env.DB.prepare(
      `UPDATE users SET email = ?, name = ?, avatar_url = ?, role = ? WHERE id = ?`
    )
      .bind(googleUser.email, googleUser.name, googleUser.picture || null, finalRole, userId)
      .run();
  } else {
    await c.env.DB.prepare(
      `INSERT INTO users (id, google_id, email, name, avatar_url, role, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`
    )
      .bind(userId, googleUser.sub, googleUser.email, googleUser.name, googleUser.picture || null, role, now)
      .run();
  }

  // Create session
  const rawToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
  const hashedSessionId = await hashToken(rawToken);
  const expiresAt = now + 30 * 24 * 3600; // 30 days

  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`
  )
    .bind(hashedSessionId, userId, expiresAt, now)
    .run();

  const headers = new Headers();
  headers.append('Location', `${appOrigin}/`);
  // Clear oauth_tx and set session cookie
  headers.append('Set-Cookie', `oauth_tx=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`);
  headers.append(
    'Set-Cookie',
    `session=${rawToken}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`
  );

  return new Response(null, { status: 302, headers });
});

auth.post('/logout', requireAuth, async (c) => {
  const session = c.get('session');
  if (session) {
    await c.env.DB.prepare(`DELETE FROM sessions WHERE id = ?`).bind(session.id).run();
  }

  const headers = new Headers();
  headers.append('Set-Cookie', `session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`);

  return c.json({ ok: true }, 200, {
    'Set-Cookie': 'session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
  });
});

export default auth;
