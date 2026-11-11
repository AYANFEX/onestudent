import { Context, Next } from 'hono';
import { Env, AppVariables } from '../types';

export async function requireAdmin(c: Context<{ Bindings: Env; Variables: AppVariables }>, next: Next) {
  const user = c.get('user');
  if (!user) {
    return c.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } },
      401
    );
  }
  if (user.role !== 'admin') {
    return c.json(
      { error: { code: 'FORBIDDEN', message: 'Admin access required' } },
      403
    );
  }
  await next();
}
