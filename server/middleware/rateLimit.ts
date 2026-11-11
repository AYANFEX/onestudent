import { Context, Next } from 'hono';
import { Env, AppVariables } from '../types';
import { checkAndIncrementAiUsage } from '../services/usage';

export async function aiRateLimitMiddleware(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  next: Next
) {
  const user = c.get('user');
  if (!user) {
    return c.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } },
      401
    );
  }

  const { allowed, resetAt, count, limit } = await checkAndIncrementAiUsage(c.env, user.id);

  if (!allowed) {
    return c.json(
      {
        error: {
          code: 'RATE_LIMITED',
          message: `Daily AI request limit reached (${count}/${limit}). Resets at ${resetAt}`,
        },
      },
      429
    );
  }

  await next();
}
