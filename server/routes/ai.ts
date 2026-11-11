import { Hono } from 'hono';
import { Env, AppVariables } from '../types';
import { requireAuth } from '../middleware/requireAuth';
import { aiRateLimitMiddleware } from '../middleware/rateLimit';
import {
  aiSummarizeSchema,
  aiExplainSchema,
  aiAskSchema,
  aiRewriteSchema,
  aiGenerateSchema,
  aiMetaSchema,
  aiMetaResponseSchema,
} from '../schemas';
import { getNoteMetadata, canReadNote, readNoteContentFromR2 } from '../services/notes';
import { getSummarizePrompt } from '../prompts/summarize';
import { getExplainPrompt } from '../prompts/explain';
import { getAskPrompt } from '../prompts/ask';
import { getRewritePrompt } from '../prompts/rewrite';
import { getGeneratePrompt } from '../prompts/generate';
import { getMetaPrompt } from '../prompts/meta';
import { createSseStreamResponse, callGeminiJson } from '../services/gemini';

const ai = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// Apply requireAuth and rate limiter to all AI routes
ai.use('*', requireAuth, aiRateLimitMiddleware);

// POST /api/ai/summarize
ai.post('/summarize', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const parsed = aiSummarizeSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: { code: 'VALIDATION', message: parsed.error.issues[0].message } }, 422);
  }

  const { noteId, style } = parsed.data;
  const note = await getNoteMetadata(c.env, noteId);
  if (!note || !canReadNote(user, note)) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note not found' } }, 404);
  }

  const noteFile = await readNoteContentFromR2(c.env, note.r2_key);
  if (!noteFile) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note content not found' } }, 404);
  }

  const truncatedContent = noteFile.content.slice(0, 30000);
  const promptPayload = getSummarizePrompt(truncatedContent, style);

  return createSseStreamResponse(c.env, user.id, promptPayload, truncatedContent.length);
});

// POST /api/ai/explain
ai.post('/explain', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const parsed = aiExplainSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: { code: 'VALIDATION', message: parsed.error.issues[0].message } }, 422);
  }

  const { noteId, selection, level } = parsed.data;
  const note = await getNoteMetadata(c.env, noteId);
  if (!note || !canReadNote(user, note)) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note not found' } }, 404);
  }

  const noteFile = await readNoteContentFromR2(c.env, note.r2_key);
  if (!noteFile) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note content not found' } }, 404);
  }

  const truncatedContent = noteFile.content.slice(0, 30000);
  const truncatedSelection = selection ? selection.slice(0, 8000) : undefined;
  const promptPayload = getExplainPrompt(truncatedContent, truncatedSelection, level);

  const totalInputChars = truncatedContent.length + (truncatedSelection?.length || 0);
  return createSseStreamResponse(c.env, user.id, promptPayload, totalInputChars);
});

// POST /api/ai/ask
ai.post('/ask', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const parsed = aiAskSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: { code: 'VALIDATION', message: parsed.error.issues[0].message } }, 422);
  }

  const { noteId, question } = parsed.data;
  const note = await getNoteMetadata(c.env, noteId);
  if (!note || !canReadNote(user, note)) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note not found' } }, 404);
  }

  const noteFile = await readNoteContentFromR2(c.env, note.r2_key);
  if (!noteFile) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Note content not found' } }, 404);
  }

  const truncatedContent = noteFile.content.slice(0, 30000);
  const truncatedQuestion = question.slice(0, 1000);
  const promptPayload = getAskPrompt(truncatedContent, truncatedQuestion);

  const totalInputChars = truncatedContent.length + truncatedQuestion.length;
  return createSseStreamResponse(c.env, user.id, promptPayload, totalInputChars);
});

// POST /api/ai/rewrite
ai.post('/rewrite', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const parsed = aiRewriteSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: { code: 'VALIDATION', message: parsed.error.issues[0].message } }, 422);
  }

  const { text, mode, tone } = parsed.data;
  const truncatedText = text.slice(0, 8000);
  const promptPayload = getRewritePrompt(truncatedText, mode, tone);

  return createSseStreamResponse(c.env, user.id, promptPayload, truncatedText.length);
});

// POST /api/ai/generate
ai.post('/generate', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const parsed = aiGenerateSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: { code: 'VALIDATION', message: parsed.error.issues[0].message } }, 422);
  }

  const { topic, stage, outline } = parsed.data;
  const truncatedTopic = topic.slice(0, 300);
  const truncatedOutline = outline ? outline.slice(0, 10000) : undefined;
  const promptPayload = getGeneratePrompt(truncatedTopic, stage, truncatedOutline);

  const totalInputChars = truncatedTopic.length + (truncatedOutline?.length || 0);
  return createSseStreamResponse(c.env, user.id, promptPayload, totalInputChars);
});

// POST /api/ai/meta (JSON response)
ai.post('/meta', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const parsed = aiMetaSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: { code: 'VALIDATION', message: parsed.error.issues[0].message } }, 422);
  }

  const { content } = parsed.data;
  const truncatedContent = content.slice(0, 30000);
  const promptPayload = getMetaPrompt(truncatedContent);

  try {
    const metaResult = await callGeminiJson(
      c.env,
      user.id,
      promptPayload,
      truncatedContent.length,
      (data) => aiMetaResponseSchema.parse(data)
    );
    return c.json(metaResult);
  } catch (err: any) {
    console.error('AI meta generation error:', err);
    return c.json(
      { error: { code: err.code || 'UPSTREAM_AI', message: err.message || 'Failed to generate title and tags' } },
      502
    );
  }
});

export default ai;
