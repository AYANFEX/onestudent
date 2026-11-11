import { Hono } from 'hono';
import { Env, AppVariables } from './types';
import { sessionMiddleware } from './middleware/session';
import { csrfMiddleware } from './middleware/csrf';
import authRouter from './routes/auth';
import notesRouter from './routes/notes';
import aiRouter from './routes/ai';
import adminRouter from './routes/admin';

export const app = new Hono<{ Bindings: Env; Variables: AppVariables }>().basePath('/api');

// Global middleware
app.use('*', sessionMiddleware);
app.use('*', csrfMiddleware);

// Global Error Handler
app.onError((err, c) => {
  console.error('Unhandled Application Error:', err);
  const status = (err as any).status || 500;
  return c.json(
    {
      error: {
        code: (err as any).code || 'INTERNAL',
        message: err.message || 'An internal server error occurred',
      },
    },
    status
  );
});

// Health check
app.get('/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

// GET /api/me
app.get('/me', (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ user: null });
  }
  return c.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar_url: user.avatar_url,
      role: user.role,
      status: user.status,
    },
  });
});

// Routers
app.route('/auth', authRouter);
app.route('/notes', notesRouter);
app.route('/ai', aiRouter);
app.route('/admin', adminRouter);

export default app;
