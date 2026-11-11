import { Hono } from 'hono';
import { Env, AppVariables } from '../types';
import { requireAuth } from '../middleware/requireAuth';
import { createNoteSchema, updateNoteSchema } from '../schemas';
import {
  getNoteMetadata,
  canReadNote,
  readNoteContentFromR2,
  createNote,
  updateNote,
  deleteNote,
  listNotes,
} from '../services/notes';

const notes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// List notes (public feed or my notes)
notes.get('/', async (c) => {
  const scope = (c.req.query('scope') || 'public') as 'mine' | 'public';
  const q = c.req.query('q');
  const tag = c.req.query('tag');
  const cursor = c.req.query('cursor');
  const limitStr = c.req.query('limit');
  const limit = limitStr ? parseInt(limitStr, 10) : 20;

  const user = c.get('user');

  if (scope === 'mine') {
    if (!user) {
      return c.json(
        { error: { code: 'UNAUTHENTICATED', message: 'Authentication required to view your notes' } },
        401
      );
    }
  }

  try {
    const result = await listNotes(c.env, {
      scope,
      userId: user?.id,
      q,
      tag,
      cursor,
      limit,
    });
    return c.json(result);
  } catch (err: any) {
    console.error('List notes error:', err);
    return c.json({ error: { code: 'INTERNAL', message: 'Failed to list notes' } }, 500);
  }
});

// Create note
notes.post('/', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));

  const parsed = createNoteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: 'VALIDATION', message: parsed.error.issues[0].message } },
      422
    );
  }

  try {
    const note = await createNote(c.env, user.id, parsed.data);
    return c.json({ note }, 201);
  } catch (err: any) {
    console.error('Create note error:', err);
    if (err.code === 'VALIDATION') {
      return c.json({ error: { code: 'VALIDATION', message: err.message } }, 422);
    }
    return c.json({ error: { code: 'INTERNAL', message: 'Failed to create note' } }, 500);
  }
});

// Get note by ID
notes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const user = c.get('user');

  const note = await getNoteMetadata(c.env, id);
  if (!note || !canReadNote(user, note)) {
    // Return 404 to avoid probing private note IDs
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note not found' } }, 404);
  }

  try {
    const noteFile = await readNoteContentFromR2(c.env, note.r2_key);
    if (!noteFile) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Note body not found' } }, 404);
    }

    return c.json({
      note,
      content: noteFile.content,
    });
  } catch (err: any) {
    console.error('Get note content error:', err);
    return c.json({ error: { code: 'INTERNAL', message: 'Failed to read note content' } }, 500);
  }
});

// Update note
notes.put('/:id', requireAuth, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;

  const existing = await getNoteMetadata(c.env, id);
  if (!existing || !canReadNote(user, existing)) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note not found' } }, 404);
  }

  if (existing.owner_id !== user.id && user.role !== 'admin') {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Only the note owner can modify this note' } }, 403);
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = updateNoteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: 'VALIDATION', message: parsed.error.issues[0].message } },
      422
    );
  }

  try {
    const updated = await updateNote(c.env, existing, parsed.data);
    return c.json({ note: updated });
  } catch (err: any) {
    console.error('Update note error:', err);
    return c.json({ error: { code: 'INTERNAL', message: 'Failed to update note' } }, 500);
  }
});

// Delete note
notes.delete('/:id', requireAuth, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;

  const existing = await getNoteMetadata(c.env, id);
  if (!existing || !canReadNote(user, existing)) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note not found' } }, 404);
  }

  if (existing.owner_id !== user.id && user.role !== 'admin') {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Only the note owner or admin can delete this note' } }, 403);
  }

  try {
    await deleteNote(c.env, id, existing.r2_key);
    return c.json({ ok: true });
  } catch (err: any) {
    console.error('Delete note error:', err);
    return c.json({ error: { code: 'INTERNAL', message: 'Failed to delete note' } }, 500);
  }
});

export default notes;
