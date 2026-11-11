import { Hono } from 'hono';
import { Env, AppVariables } from '../types';
import { requireAdmin } from '../middleware/requireAdmin';
import { adminUserPatchSchema, adminNotePatchSchema } from '../schemas';
import { getNoteMetadata, deleteNote } from '../services/notes';
import { getUtcToday } from '../services/usage';

const admin = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// Require admin middleware for all routes
admin.use('*', requireAdmin);

// GET /api/admin/users
admin.get('/users', async (c) => {
  const q = c.req.query('q') || '';
  const limit = Math.min(parseInt(c.req.query('limit') || '20', 10), 50);
  const offset = parseInt(c.req.query('offset') || '0', 10);

  let query = `SELECT id, google_id, email, name, avatar_url, role, status, created_at FROM users`;
  const params: any[] = [];

  if (q.trim()) {
    query += ` WHERE email LIKE ? OR name LIKE ?`;
    const pattern = `%${q.trim()}%`;
    params.push(pattern, pattern);
  }

  query += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
  params.push(limit, offset);

  const { results: users } = await c.env.DB.prepare(query).bind(...params).all();

  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) as total FROM users ${q.trim() ? 'WHERE email LIKE ? OR name LIKE ?' : ''}`
  )
    .bind(...(q.trim() ? [`%${q.trim()}%`, `%${q.trim()}%`] : []))
    .first<{ total: number }>();

  return c.json({ users, total: countRow?.total || 0 });
});

// PATCH /api/admin/users/:id
admin.patch('/users/:id', async (c) => {
  const targetUserId = c.req.param('id');
  const currentUser = c.get('user')!;

  if (targetUserId === currentUser.id) {
    return c.json({ error: { code: 'FORBIDDEN', message: 'An admin cannot demote or ban themselves' } }, 403);
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = adminUserPatchSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: { code: 'VALIDATION', message: parsed.error.issues[0].message } }, 422);
  }

  const { role, status } = parsed.data;
  if (!role && !status) {
    return c.json({ error: { code: 'VALIDATION', message: 'No updates provided' } }, 422);
  }

  const existing = await c.env.DB.prepare(`SELECT id, role, status FROM users WHERE id = ?`)
    .bind(targetUserId)
    .first<{ id: string; role: string; status: string }>();

  if (!existing) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'User not found' } }, 404);
  }

  const newRole = role || existing.role;
  const newStatus = status || existing.status;

  await c.env.DB.prepare(`UPDATE users SET role = ?, status = ? WHERE id = ?`)
    .bind(newRole, newStatus, targetUserId)
    .run();

  // If banned, invalidate all active sessions for this user
  if (newStatus === 'banned') {
    await c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(targetUserId).run();
  }

  return c.json({ ok: true, id: targetUserId, role: newRole, status: newStatus });
});

// GET /api/admin/notes
admin.get('/notes', async (c) => {
  const statusFilter = c.req.query('status'); // 'active' | 'unpublished'
  const limit = Math.min(parseInt(c.req.query('limit') || '20', 10), 50);
  const offset = parseInt(c.req.query('offset') || '0', 10);

  let query = `
    SELECT n.id, n.owner_id, n.title, n.visibility, n.tags, n.excerpt, n.r2_key, n.size, n.status, n.created_at, n.updated_at, u.name as owner_name, u.email as owner_email
    FROM notes n
    JOIN users u ON n.owner_id = u.id
    WHERE n.visibility = 'public'
  `;
  const params: any[] = [];

  if (statusFilter === 'active' || statusFilter === 'unpublished') {
    query += ` AND n.status = ?`;
    params.push(statusFilter);
  }

  query += ` ORDER BY n.updated_at DESC LIMIT ? OFFSET ?`;
  params.push(limit, offset);

  const { results } = await c.env.DB.prepare(query).bind(...params).all<any>();

  const notes = results.map((row) => {
    let parsedTags = [];
    try {
      parsedTags = JSON.parse(row.tags);
    } catch {}
    return { ...row, tags: parsedTags };
  });

  return c.json({ notes });
});

// PATCH /api/admin/notes/:id
admin.patch('/notes/:id', async (c) => {
  const noteId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));

  const parsed = adminNotePatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: { code: 'VALIDATION', message: parsed.error.issues[0].message } }, 422);
  }

  const existing = await getNoteMetadata(c.env, noteId);
  if (!existing) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note not found' } }, 404);
  }

  await c.env.DB.prepare(`UPDATE notes SET status = ? WHERE id = ?`)
    .bind(parsed.data.status, noteId)
    .run();

  return c.json({ ok: true, id: noteId, status: parsed.data.status });
});

// DELETE /api/admin/notes/:id
admin.delete('/notes/:id', async (c) => {
  const noteId = c.req.param('id');
  const existing = await getNoteMetadata(c.env, noteId);

  if (!existing) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note not found' } }, 404);
  }

  await deleteNote(c.env, noteId, existing.r2_key);
  return c.json({ ok: true });
});

// GET /api/admin/stats
admin.get('/stats', async (c) => {
  const today = getUtcToday();

  // Calculate date 7 days ago
  const date7DaysAgo = new Date();
  date7DaysAgo.setUTCDate(date7DaysAgo.getUTCDate() - 6);
  const day7AgoStr = date7DaysAgo.toISOString().split('T')[0];

  const totalUsersRow = await c.env.DB.prepare(`SELECT COUNT(*) as count FROM users`).first<{ count: number }>();
  const totalPublicNotesRow = await c.env.DB.prepare(
    `SELECT COUNT(*) as count FROM notes WHERE visibility = 'public'`
  ).first<{ count: number }>();
  const totalPrivateNotesRow = await c.env.DB.prepare(
    `SELECT COUNT(*) as count FROM notes WHERE visibility = 'private'`
  ).first<{ count: number }>();

  const aiTodayRow = await c.env.DB.prepare(
    `SELECT SUM(count) as total_calls, SUM(input_chars) as total_input, SUM(output_chars) as total_output 
     FROM ai_usage WHERE day = ?`
  )
    .bind(today)
    .first<{ total_calls: number | null; total_input: number | null; total_output: number | null }>();

  const ai7DaysRow = await c.env.DB.prepare(
    `SELECT SUM(count) as total_calls FROM ai_usage WHERE day >= ?`
  )
    .bind(day7AgoStr)
    .first<{ total_calls: number | null }>();

  const { results: topUsers } = await c.env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.avatar_url, SUM(a.count) as total_calls, SUM(a.input_chars + a.output_chars) as total_chars
     FROM ai_usage a
     JOIN users u ON a.user_id = u.id
     GROUP BY a.user_id
     ORDER BY total_calls DESC
     LIMIT 10`
  ).all<any>();

  return c.json({
    usersCount: totalUsersRow?.count || 0,
    notes: {
      public: totalPublicNotesRow?.count || 0,
      private: totalPrivateNotesRow?.count || 0,
    },
    aiUsage: {
      todayCalls: aiTodayRow?.total_calls || 0,
      todayInputChars: aiTodayRow?.total_input || 0,
      todayOutputChars: aiTodayRow?.total_output || 0,
      last7DaysCalls: ai7DaysRow?.total_calls || 0,
    },
    topUsers,
  });
});

export default admin;
