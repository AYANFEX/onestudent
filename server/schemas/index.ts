import { z } from 'zod';

export const createNoteSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200, 'Title too long'),
  content: z.string().max(200 * 1024, 'Content exceeds 200 KB limit'),
  visibility: z.enum(['private', 'public']).default('private'),
  tags: z.array(z.string().trim().toLowerCase().max(30)).max(20).default([]),
});

export const updateNoteSchema = z.object({
  title: z.string().trim().min(1, 'Title cannot be empty').max(200, 'Title too long').optional(),
  content: z.string().max(200 * 1024, 'Content exceeds 200 KB limit').optional(),
  visibility: z.enum(['private', 'public']).optional(),
  tags: z.array(z.string().trim().toLowerCase().max(30)).max(20).optional(),
});

export const aiSummarizeSchema = z.object({
  noteId: z.string().uuid('Invalid note ID'),
  style: z.enum(['short', 'bullets', 'tldr']).default('short'),
});

export const aiExplainSchema = z.object({
  noteId: z.string().uuid('Invalid note ID'),
  selection: z.string().max(8000, 'Selection exceeds 8,000 characters').optional(),
  level: z.enum(['simple', 'detailed']).default('simple'),
});

export const aiAskSchema = z.object({
  noteId: z.string().uuid('Invalid note ID'),
  question: z.string().trim().min(1, 'Question is required').max(1000, 'Question exceeds 1,000 characters'),
});

export const aiRewriteSchema = z.object({
  text: z.string().min(1, 'Text to rewrite is required').max(8000, 'Text exceeds 8,000 characters'),
  mode: z.enum(['improve', 'shorten', 'expand', 'grammar', 'tone']),
  tone: z.string().max(50).optional(),
});

export const aiGenerateSchema = z.object({
  topic: z.string().trim().min(1, 'Topic is required').max(300, 'Topic exceeds 300 characters'),
  stage: z.enum(['outline', 'draft']),
  outline: z.string().max(10000).optional(),
});

export const aiMetaSchema = z.object({
  content: z.string().min(1, 'Content is required').max(30000, 'Content exceeds 30,000 characters'),
});

export const aiMetaResponseSchema = z.object({
  title: z.string().max(80),
  tags: z.array(z.string().toLowerCase()),
});

export const adminUserPatchSchema = z.object({
  role: z.enum(['user', 'admin']).optional(),
  status: z.enum(['active', 'banned']).optional(),
});

export const adminNotePatchSchema = z.object({
  status: z.enum(['active', 'unpublished']),
});
