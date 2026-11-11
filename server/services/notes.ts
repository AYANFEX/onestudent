import { Env, NoteMetadata, NoteFile, User } from '../types';

export function stripMarkdown(markdown: string): string {
  if (!markdown) return '';
  return markdown
    .replace(/^#+\s+/gm, '') // Remove headers
    .replace(/(\*\*|__)(.*?)\1/g, '$2') // Remove bold
    .replace(/(\*|_)(.*?)\1/g, '$2') // Remove italics
    .replace(/`{3}[\s\S]*?`{3}/g, '') // Remove code blocks
    .replace(/`([^`]+)`/g, '$1') // Remove inline code
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Remove links
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '') // Remove images
    .replace(/^\s*>+\s?/gm, '') // Remove blockquotes
    .replace(/^\s*[-+*]\s+/gm, '') // Remove list bullets
    .replace(/^\s*\d+\.\s+/gm, '') // Remove numbered lists
    .replace(/\s+/g, ' ')
    .trim();
}

export function canReadNote(user: User | null, note: NoteMetadata): boolean {
  if (user && note.owner_id === user.id) return true;
  if (user && user.role === 'admin') return true;
  if (note.visibility === 'public' && note.status === 'active') return true;
  return false;
}

export async function getNoteMetadata(env: Env, id: string): Promise<NoteMetadata | null> {
  const row = await env.DB.prepare(
    `SELECT id, owner_id, title, visibility, tags, excerpt, r2_key, size, status, created_at, updated_at
     FROM notes WHERE id = ?`
  )
    .bind(id)
    .first<{
      id: string;
      owner_id: string;
      title: string;
      visibility: 'private' | 'public';
      tags: string;
      excerpt: string;
      r2_key: string;
      size: number;
      status: 'active' | 'unpublished';
      created_at: number;
      updated_at: number;
    }>();

  if (!row) return null;

  let parsedTags: string[] = [];
  try {
    parsedTags = JSON.parse(row.tags);
  } catch {
    parsedTags = [];
  }

  return {
    ...row,
    tags: parsedTags,
  };
}

export async function readNoteContentFromR2(env: Env, r2Key: string): Promise<NoteFile | null> {
  const obj = await env.NOTES.get(r2Key);
  if (!obj) return null;
  const jsonText = await obj.text();
  const noteFile = JSON.parse(jsonText) as NoteFile;
  if (noteFile.version !== 1) {
    throw new Error(`Unsupported note format version: ${noteFile.version}`);
  }
  return noteFile;
}

export async function getUserNoteCount(env: Env, userId: string): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) as count FROM notes WHERE owner_id = ?`)
    .bind(userId)
    .first<{ count: number }>();
  return row ? row.count : 0;
}

export async function createNote(
  env: Env,
  userId: string,
  data: { title: string; content: string; visibility: 'private' | 'public'; tags: string[] }
): Promise<NoteMetadata> {
  const count = await getUserNoteCount(env, userId);
  if (count >= 500) {
    const err = new Error('User note cap of 500 reached') as any;
    err.code = 'VALIDATION';
    throw err;
  }

  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const r2Key = `notes/${id}.note`;
  const excerpt = stripMarkdown(data.content).slice(0, 300);

  const noteFile: NoteFile = {
    version: 1,
    id,
    content: data.content,
    createdAt: now,
    updatedAt: now,
  };

  const jsonString = JSON.stringify(noteFile);
  const size = new TextEncoder().encode(jsonString).byteLength;

  // Write ordering: R2 first, then D1
  await env.NOTES.put(r2Key, jsonString, {
    httpMetadata: { contentType: 'application/json' },
  });

  const tagsJson = JSON.stringify(data.tags);

  await env.DB.prepare(
    `INSERT INTO notes (id, owner_id, title, visibility, tags, excerpt, r2_key, size, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
  )
    .bind(id, userId, data.title, data.visibility, tagsJson, excerpt, r2Key, size, now, now)
    .run();

  return {
    id,
    owner_id: userId,
    title: data.title,
    visibility: data.visibility,
    tags: data.tags,
    excerpt,
    r2_key: r2Key,
    size,
    status: 'active',
    created_at: now,
    updated_at: now,
  };
}

export async function updateNote(
  env: Env,
  existing: NoteMetadata,
  updates: { title?: string; content?: string; visibility?: 'private' | 'public'; tags?: string[] }
): Promise<NoteMetadata> {
  const now = Math.floor(Date.now() / 1000);
  const newTitle = updates.title !== undefined ? updates.title : existing.title;
  const newVisibility = updates.visibility !== undefined ? updates.visibility : existing.visibility;
  const newTags = updates.tags !== undefined ? updates.tags : existing.tags;

  let newExcerpt = existing.excerpt;
  let newSize = existing.size;

  if (updates.content !== undefined) {
    newExcerpt = stripMarkdown(updates.content).slice(0, 300);
    const noteFile: NoteFile = {
      version: 1,
      id: existing.id,
      content: updates.content,
      createdAt: existing.created_at,
      updatedAt: now,
    };
    const jsonString = JSON.stringify(noteFile);
    newSize = new TextEncoder().encode(jsonString).byteLength;

    // R2 first
    await env.NOTES.put(existing.r2_key, jsonString, {
      httpMetadata: { contentType: 'application/json' },
    });
  }

  // D1 second
  await env.DB.prepare(
    `UPDATE notes 
     SET title = ?, visibility = ?, tags = ?, excerpt = ?, size = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(newTitle, newVisibility, JSON.stringify(newTags), newExcerpt, newSize, now, existing.id)
    .run();

  return {
    ...existing,
    title: newTitle,
    visibility: newVisibility,
    tags: newTags,
    excerpt: newExcerpt,
    size: newSize,
    updated_at: now,
  };
}

export async function deleteNote(env: Env, id: string, r2Key: string): Promise<void> {
  // Write ordering for delete: D1 first, then R2
  await env.DB.prepare(`DELETE FROM notes WHERE id = ?`).bind(id).run();
  try {
    await env.NOTES.delete(r2Key);
  } catch (e) {
    console.error('Failed to delete R2 object after D1 delete:', e);
  }
}

export async function listNotes(
  env: Env,
  opts: {
    scope: 'mine' | 'public';
    userId?: string;
    q?: string;
    tag?: string;
    cursor?: string; // encoded "updated_at:id"
    limit?: number;
  }
): Promise<{ items: NoteMetadata[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(opts.limit || 20, 1), 50);

  const conditions: string[] = [];
  const params: any[] = [];

  if (opts.scope === 'mine') {
    conditions.push(`owner_id = ?`);
    params.push(opts.userId);
  } else {
    conditions.push(`visibility = 'public'`);
    conditions.push(`status = 'active'`);
  }

  if (opts.q && opts.q.trim()) {
    const searchPattern = `%${opts.q.trim()}%`;
    conditions.push(`(title LIKE ? OR tags LIKE ? OR excerpt LIKE ?)`);
    params.push(searchPattern, searchPattern, searchPattern);
  }

  if (opts.tag && opts.tag.trim()) {
    const tagPattern = `%"${opts.tag.trim().toLowerCase()}"%`;
    conditions.push(`tags LIKE ?`);
    params.push(tagPattern);
  }

  if (opts.cursor) {
    const [cursorUpdatedAtStr, cursorId] = opts.cursor.split(':');
    const cursorUpdatedAt = parseInt(cursorUpdatedAtStr, 10);
    if (!isNaN(cursorUpdatedAt) && cursorId) {
      conditions.push(`(updated_at < ? OR (updated_at = ? AND id < ?))`);
      params.push(cursorUpdatedAt, cursorUpdatedAt, cursorId);
    }
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const query = `
    SELECT id, owner_id, title, visibility, tags, excerpt, r2_key, size, status, created_at, updated_at
    FROM notes
    ${whereClause}
    ORDER BY updated_at DESC, id DESC
    LIMIT ?
  `;

  params.push(limit + 1);

  const { results } = await env.DB.prepare(query).bind(...params).all<{
    id: string;
    owner_id: string;
    title: string;
    visibility: 'private' | 'public';
    tags: string;
    excerpt: string;
    r2_key: string;
    size: number;
    status: 'active' | 'unpublished';
    created_at: number;
    updated_at: number;
  }>();

  const hasMore = results.length > limit;
  const itemsRows = hasMore ? results.slice(0, limit) : results;

  const items: NoteMetadata[] = itemsRows.map((row) => {
    let parsedTags: string[] = [];
    try {
      parsedTags = JSON.parse(row.tags);
    } catch {
      parsedTags = [];
    }
    return { ...row, tags: parsedTags };
  });

  let nextCursor: string | null = null;
  if (hasMore && items.length > 0) {
    const lastItem = items[items.length - 1];
    nextCursor = `${lastItem.updated_at}:${lastItem.id}`;
  }

  return { items, nextCursor };
}
