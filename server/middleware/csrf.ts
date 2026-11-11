import { Context, Next } from 'hono';
import { Env, AppVariables } from '../types';

export async function csrfMiddleware(c: Context<{ Bindings: Env; Variables: AppVariables }>, next: Next) {
  const method = c.req.method.toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const requestedWith = c.req.header('X-Requested-With');
    const origin = c.req.header('Origin');
    const appOrigin = c.env.APP_ORIGIN;

    if (requestedWith !== 'enote') {
      return c.json(
        { error: { code: 'FORBIDDEN', message: 'Missing or invalid X-Requested-With header' } },
        403
      );
    }

    if (origin && appOrigin && origin !== appOrigin) {
      return c.json(
        { error: { code: 'FORBIDDEN', message: 'CSRF Origin mismatch' } },
        403
      );
    }
  }
  await next();
}
