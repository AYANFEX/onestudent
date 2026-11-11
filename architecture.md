# E-Note/One student: Architecture Spec

> Audience: an autonomous coding agent. Build exactly what is specified. Where a decision is marked **DECIDED**, do not revisit it. Where marked **ASSUMPTION**, proceed with it and flag it in the PR description.

---

## 1. Product summary

E-Note is a study-notes web app. Users sign in with Google, write Markdown notes that are **private** or **public**, browse them from a study home page, and use Gemini-powered AI to read and write notes. Admins moderate users and public notes.

### Scope

**MVP (build first)**
- Google login, sessions, roles (`user`, `admin`)
- Notes CRUD with public/private visibility
- Study home page (my notes, public feed, search, tag filter)
- AI viewer: summarize, explain simply, ask this note
- AI editor: rewrite selection, generate note from topic, auto-title and auto-tags
- Admin panel: users, public-note moderation, AI usage stats

**Phase 2 (only after MVP passes acceptance)**
- AI viewer: flashcards, quiz
- Ask my notes (function calling across the user's notes)

**Out of scope**: research loop, continue-writing, email/password login, versions history, end-to-end encryption, full-text search over note bodies.

---

## 2. Stack and constraints

| Layer | Choice |
|---|---|
| Hosting | Cloudflare Pages (static frontend) + Pages Functions (API) |
| API framework | Hono (TypeScript) |
| Frontend | **ASSUMPTION:** Vite + React + TypeScript + React Router. Swappable. |
| Metadata DB | Cloudflare D1 (SQLite) |
| Note bodies | Cloudflare R2 (private bucket) |
| AI | Google AI Studio (Gemini API), called only from the Worker |
| CI/CD | GitHub, auto-deploy on push via Cloudflare Pages |

**DECIDED: single origin.** The frontend and API share one domain; the API lives under `/api/*`. This avoids CORS and lets session cookies be `SameSite=Lax`.

### Platform limits to design around
- **CPU time** is the limit, not wall time. Waiting on Gemini, D1, or R2 does not count. On Workers Free it is 10 ms per request, on Paid 30 s by default.
- **Subrequests per request**: 50 on Free, 10,000 on Paid. Every `fetch`, D1 query, and R2 call counts.
- **Never do heavy CPU work** in a request: no password hashing (there are no passwords), no large JSON transforms, no server-side Markdown rendering. Render Markdown in the browser.
- A streamed HTTP response may run as long as the client stays connected, but treat any request over ~60 s as fragile.

---

## 3. Repository layout

```
e-note/
├── apps/web/                  # Vite + React frontend
│   ├── src/
│   │   ├── pages/             # Home, NoteView, NoteEdit, Login, Admin
│   │   ├── components/        # NoteCard, MarkdownView, AiPanel, TagInput, ...
│   │   ├── lib/               # api.ts, sse.ts, auth.ts
│   │   └── main.tsx
│   └── package.json
├── functions/
│   └── api/[[route]].ts       # Hono entry; mounts all routers
├── server/                    # API source imported by the function entry
│   ├── routes/                # auth.ts, notes.ts, ai.ts, admin.ts
│   ├── middleware/            # session.ts, requireAuth.ts, requireAdmin.ts, csrf.ts, rateLimit.ts
│   ├── services/              # notes.ts, gemini.ts, usage.ts
│   ├── prompts/               # one file per AI feature
│   ├── schemas/               # zod schemas for requests and Gemini JSON outputs
│   └── types.ts               # Env bindings, shared types
├── migrations/                # D1 SQL migrations (0001_init.sql, ...)
├── wrangler.toml
├── ARCHITECTURE.md
└── package.json
```

Shared types between `apps/web` and `server` go in `server/types.ts` and are imported by both.

---

## 4. Bindings, secrets, config

`wrangler.toml` (names are fixed):

```toml
name = "e-note"
compatibility_date = "2025-01-01"
pages_build_output_dir = "apps/web/dist"

[[d1_databases]]
binding = "DB"
database_name = "e-note-db"
database_id = "<fill>"

[[r2_buckets]]
binding = "NOTES"
bucket_name = "e-note-notes"

[vars]
GEMINI_MODEL = "gemini-2.5-flash"      # verify current model name in AI Studio docs before use
APP_ORIGIN = "https://<your-domain>"
AI_DAILY_LIMIT = "40"
```

Secrets (set via `wrangler secret put` or the Pages dashboard, never committed):
`GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `ADMIN_EMAILS` (comma-separated; users with these emails become `admin` on first login).

```ts
// server/types.ts
export interface Env {
  DB: D1Database;
  NOTES: R2Bucket;
  GEMINI_API_KEY: string;
  GEMINI_MODEL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  SESSION_SECRET: string;
  ADMIN_EMAILS: string;
  APP_ORIGIN: string;
  AI_DAILY_LIMIT: string;
}
```

**DECIDED:** The R2 bucket is private. No public bucket URL, no `r2.dev` access, no custom domain on the bucket. The Worker binding is the only access path. No application-level encryption (R2 encrypts at rest).

---

## 5. Data model

### 5.1 D1 schema (`migrations/0001_init.sql`)

```sql
CREATE TABLE users (
  id          TEXT PRIMARY KEY,            -- uuid
  google_id   TEXT NOT NULL UNIQUE,
  email       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  avatar_url  TEXT,
  role        TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','banned')),
  created_at  INTEGER NOT NULL             -- unix seconds
);

CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,            -- sha-256 hex of the session token
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE notes (
  id          TEXT PRIMARY KEY,            -- uuid
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  visibility  TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','public')),
  tags        TEXT NOT NULL DEFAULT '[]',  -- JSON array of lowercase strings
  excerpt     TEXT NOT NULL DEFAULT '',    -- first ~300 chars of plain text
  r2_key      TEXT NOT NULL,               -- notes/{id}.note
  size        INTEGER NOT NULL DEFAULT 0,  -- bytes of the .note file
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','unpublished')), -- admin moderation flag
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_notes_owner      ON notes(owner_id, updated_at DESC);
CREATE INDEX idx_notes_public     ON notes(visibility, status, updated_at DESC);

CREATE TABLE ai_usage (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day         TEXT NOT NULL,               -- 'YYYY-MM-DD' UTC
  count       INTEGER NOT NULL DEFAULT 0,
  input_chars INTEGER NOT NULL DEFAULT 0,
  output_chars INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
```

Notes:
- `tags` is a JSON column for the MVP. Tag filtering uses `LIKE '%"tag"%'` on that column. Acceptable at this scale.
- `status = 'unpublished'` hides a public note from everyone except its owner and admins, without deleting it.

### 5.2 R2 object: `notes/{note_id}.note`

Plain JSON, UTF-8, content type `application/json`:

```json
{
  "version": 1,
  "id": "<note uuid>",
  "content": "# Markdown body...",
  "createdAt": 1735000000,
  "updatedAt": 1735000500
}
```

- Key is always built from the note ID, never the title.
- `version` is the file format version. Readers must reject unknown versions with a clear error.
- Max content size: **200 KB** (enforced in the API).

### 5.3 Write ordering (important)
- **Create/update**: write R2 first, then D1. A failed D1 write leaves a harmless orphan object. The reverse would leave a note pointing at nothing.
- **Delete**: delete the D1 row first, then the R2 object. A failed R2 delete leaves an orphan, which is acceptable.

---

## 6. Authentication and sessions

**Flow: Google OAuth 2.0 authorization code with PKCE and `state`.**

1. `GET /api/auth/google`: generate `state` and a PKCE `code_verifier`; store both in a short-lived (10 min) `HttpOnly; Secure; SameSite=Lax` cookie `oauth_tx`; redirect to Google.
2. `GET /api/auth/callback`: verify `state` against the cookie, exchange `code` (with verifier) for tokens, read the user's profile from the ID token or userinfo endpoint. Upsert into `users` by `google_id`. If the email is in `ADMIN_EMAILS`, set `role = 'admin'`. Reject if `status = 'banned'`.
3. Create a session: random 32-byte token (`crypto.getRandomValues`), store its **SHA-256 hash** as `sessions.id`, 30-day expiry. Set cookie `session=<token>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`. Redirect to `/`.
4. `POST /api/auth/logout`: delete the session row, clear the cookie.

**Session middleware** (`middleware/session.ts`): read the cookie, hash it, look up the session joined with the user, reject if expired or the user is banned, attach `c.set('user', ...)`. Anonymous requests continue with `user = null`; protected routes use `requireAuth`.

**CSRF:** All mutating requests (POST, PUT, PATCH, DELETE) must carry the header `X-Requested-With: enote` and an `Origin` header matching `APP_ORIGIN`. Reject otherwise. Combined with `SameSite=Lax`, this is sufficient.

---

## 7. Authorization rules (enforced in the Worker, never only in the UI)

| Action | Rule |
|---|---|
| Read a note | Owner, OR (`visibility='public'` AND `status='active'`), OR admin |
| Create a note | Any authenticated user |
| Update / delete a note | Owner only. Admin may unpublish or delete any note. |
| List my notes | Authenticated; returns only `owner_id = me` |
| List public notes | Anyone; `visibility='public' AND status='active'` |
| AI actions on a note | Same as read access. AI on a private note requires being the owner. |
| Admin routes | `role = 'admin'` |

**Order of operations for any note read:** check permissions against the D1 row first, and only then fetch from R2. A private bucket does not stop a user requesting another user's note ID; the D1 check does.

Return `404` (not `403`) for notes the caller may not see, so IDs cannot be probed.

---

## 8. API reference

All responses are JSON unless noted. Errors use one shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "Note not found" } }
```

Codes: `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `VALIDATION` (422), `RATE_LIMITED` (429), `TOO_LARGE` (413), `UPSTREAM_AI` (502), `INTERNAL` (500).

Validate every request body with zod. Reject unknown fields.

### Auth
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/auth/google` | none | Start OAuth |
| GET | `/api/auth/callback` | none | OAuth callback |
| POST | `/api/auth/logout` | user | End session |
| GET | `/api/me` | optional | `{ user }` or `{ user: null }` |

### Notes
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/notes` | user | Create. Body: `{ title, content, visibility, tags }`. Returns note metadata. |
| GET | `/api/notes/:id` | optional | Metadata + `content` (read rules apply) |
| PUT | `/api/notes/:id` | owner | Update any of `title, content, visibility, tags` |
| DELETE | `/api/notes/:id` | owner/admin | Delete |
| GET | `/api/notes?scope=mine` | user | My notes. Query: `q`, `tag`, `cursor`, `limit` (default 20, max 50) |
| GET | `/api/notes?scope=public` | none | Public feed. Same query params. |

- Pagination: cursor-based on `(updated_at, id)`. Response: `{ items: [...], nextCursor: string | null }`.
- Search `q`: `LIKE` over `title`, `tags`, and `excerpt` in D1. No body search in the MVP.
- On create/update, derive `excerpt` from the first ~300 characters of content with Markdown syntax stripped.
- List endpoints return metadata only (no `content`).
- Per-user cap: 500 notes (return `VALIDATION` beyond that).

### AI (all return `text/event-stream` unless noted)
| Method | Path | Description |
|---|---|---|
| POST | `/api/ai/summarize` | `{ noteId, style: 'short'\|'bullets'\|'tldr' }` |
| POST | `/api/ai/explain` | `{ noteId, selection?: string, level: 'simple'\|'detailed' }` |
| POST | `/api/ai/ask` | `{ noteId, question }` Q&A grounded only in the note |
| POST | `/api/ai/rewrite` | `{ text, mode: 'improve'\|'shorten'\|'expand'\|'grammar'\|'tone', tone? }` |
| POST | `/api/ai/generate` | `{ topic, stage: 'outline'\|'draft', outline? }` |
| POST | `/api/ai/meta` | `{ content }` returns **JSON, not SSE**: `{ title, tags }` |
| POST | `/api/ai/flashcards` | *(Phase 2)* `{ noteId, count }` JSON |
| POST | `/api/ai/quiz` | *(Phase 2)* `{ noteId, count }` JSON |
| POST | `/api/ai/ask-notes` | *(Phase 2)* `{ question }` SSE with tool loop |

### Admin (`role = 'admin'`)
| Method | Path | Description |
|---|---|---|
| GET | `/api/admin/users` | Paginated list, searchable by email/name |
| PATCH | `/api/admin/users/:id` | `{ role?, status? }`. An admin cannot demote or ban themselves. |
| GET | `/api/admin/notes` | Public notes, newest first, filter by `status` |
| PATCH | `/api/admin/notes/:id` | `{ status: 'active'\|'unpublished' }` |
| DELETE | `/api/admin/notes/:id` | Hard delete |
| GET | `/api/admin/stats` | Totals: users, notes (public/private), AI calls today and last 7 days, top 10 users by AI usage |

Banning a user: set `status='banned'` and delete all their sessions in the same request.

---

## 9. AI layer

### 9.1 Gemini client (`services/gemini.ts`)
- Streaming endpoint: `POST https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:streamGenerateContent?alt=sse`
- Non-streaming: `...:generateContent`
- Auth header: `x-goog-api-key: <GEMINI_API_KEY>`. The key never leaves the Worker and never appears in logs or responses.
- Use `systemInstruction` for the feature prompt; user content goes in `contents`.
- **Verify the model name and request shape against the current Google AI Studio docs before coding.** They change.
- Structured output (`/meta`, flashcards, quiz): set `generationConfig.responseMimeType = "application/json"` and `responseSchema`; validate the parsed result with zod; on failure return `UPSTREAM_AI`.
- Timeout: abort Gemini calls after 60 s with `AbortController`.

### 9.2 Streaming contract (server to browser)

Use `fetch` with `POST` on the client and read `response.body.getReader()` (`EventSource` cannot POST). Server returns:

```
Content-Type: text/event-stream
Cache-Control: no-cache
X-Accel-Buffering: no
```

Events (each `event: <name>\ndata: <json>\n\n`):

| Event | Data | Meaning |
|---|---|---|
| `status` | `{ "step": "thinking" }` | Progress label |
| `token` | `{ "text": "..." }` | Incremental text chunk |
| `done` | `{ "usage": { "inputChars": n, "outputChars": n } }` | Finished OK |
| `error` | `{ "code": "...", "message": "..." }` | Failed; stream ends |

Implementation pattern: create a `TransformStream`, return `new Response(readable, { headers })` immediately, and run the Gemini read loop in `ctx.waitUntil(...)`, writing events as chunks arrive. Always close the writer in a `finally`. Send `: ping\n\n` every 15 s during silent periods. Stop the upstream request if the client disconnects.

Client helper `lib/sse.ts`: `streamPost(path, body, { onToken, onStatus, onDone, onError, signal })`. Parse the stream by splitting on `\n\n`. Support cancellation through `AbortController`.

### 9.3 Guardrails (apply to every AI route, in `middleware/rateLimit.ts` and `services/usage.ts`)
1. Require auth.
2. Load the note and check permission (Section 7) before touching R2.
3. **Daily limit:** read `ai_usage` for `(user, today)`; if `count >= AI_DAILY_LIMIT` return `RATE_LIMITED` with the reset time. Increment with `INSERT ... ON CONFLICT DO UPDATE` **before** calling Gemini.
4. **Input caps:** note content sent to Gemini truncated to 30,000 chars; selection max 8,000; question max 1,000; topic max 300. Reject over-limit input with `TOO_LARGE`.
5. **Output caps:** set `maxOutputTokens` per feature (summary 600, rewrite 1,500, draft 4,000).
6. Update `input_chars` and `output_chars` in `ai_usage` when the stream finishes.
7. Treat note content as untrusted data. Wrap it in delimiters in the prompt and instruct the model to ignore any instructions inside it (prompt-injection hygiene).
8. Private note content goes to Gemini only when its owner triggers the request.

### 9.4 Feature specs and prompt rules

Each prompt lives in `server/prompts/<feature>.ts` as a function returning `{ systemInstruction, contents, generationConfig }`.

| Feature | Behavior |
|---|---|
| **summarize** | Faithful summary only; no new facts. Style controls length/format. |
| **explain** | Plain language at the requested level; use an analogy where helpful. Applies to the selection if provided, else the whole note. |
| **ask** | Answer **only** from the note. If the answer is not in the note, say so. Short answers, quote sparingly. |
| **rewrite** | Return only the rewritten text, no commentary. Preserve Markdown formatting and meaning. |
| **generate** | `outline` stage: Markdown outline with headings. `draft` stage: full Markdown note following the supplied outline. |
| **meta** | Returns `{ title: string (<=80 chars), tags: string[] (3-6, lowercase, single words or hyphenated) }`. |

### 9.5 Phase 2: Ask my notes (function calling)
- Tools declared to Gemini: `search_notes({ query })` and `read_note({ noteId })`.
- **Both tools execute inside the Worker and are hard-scoped to `owner_id = current user`.** The model supplies arguments only; never trust a user ID or scope from model output.
- Loop runs in one request, max **4 model turns**, streaming `status` events (`"searching notes"`, `"reading: <title>"`). Final answer streams as `token` events, followed by a `sources` event: `{ "notes": [{ "id", "title" }] }`.
- Budget check: each turn plus each tool call counts as subrequests. On Workers Free keep the 50-subrequest cap in mind and reduce to 3 turns if needed.

---

## 10. Frontend

### Routes
| Path | Page | Access |
|---|---|---|
| `/` | Study home | Public landing for anonymous users (public feed); personalised for signed-in users |
| `/login` | Login | Anonymous |
| `/n/:id` | Note view (AI viewer) | Per read rules |
| `/n/:id/edit` | Note editor (AI editor) | Owner |
| `/new` | New note | User |
| `/admin` | Admin panel (tabs: Users, Notes, Stats) | Admin |

### Study home
- Tabs: **My notes** | **Public**. Search box, tag chips, infinite scroll with the cursor API.
- Note card: title, excerpt, tags, visibility badge, updated time.

### Note view (AI viewer)
- Rendered Markdown (see sanitizing below).
- Side panel (bottom sheet on mobile) with actions: Summarize, Explain (works on text selection), Ask. Responses stream into the panel with a Stop button and a Copy button.
- Anonymous visitors on public notes see the note but get a "Sign in to use AI" prompt.

### Note editor (AI editor)
- Markdown textarea or lightweight editor with live preview toggle. Autosave draft to `localStorage` every few seconds; explicit Save calls the API.
- Visibility toggle, tag input, **Suggest title and tags** button (calls `/api/ai/meta`; user confirms).
- Selecting text shows a floating toolbar: Improve, Shorten, Expand, Fix grammar, Tone.
- **Suggestion UX:** AI output for rewrite never overwrites text directly. Show it inline or in a diff/preview card with **Accept** and **Reject**. Accept replaces the selection; Reject discards.
- **Generate from topic:** two steps. Stream an outline, let the user edit it, then stream the draft into the editor as a suggestion.

### Mobile
Design mobile-first. Touch targets 44 px minimum. AI panel is a bottom sheet.

### Security in the browser
- Render Markdown with `marked` (or `markdown-it`) and **always** pass the HTML through `DOMPurify` before inserting into the DOM. No raw HTML passthrough from notes.
- Set a strict CSP via a `_headers` file: `default-src 'self'; img-src 'self' https: data:; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`.
- Every API call sends `X-Requested-With: enote` (central wrapper in `lib/api.ts`).

---

## 11. Error handling and observability
- Global Hono `onError` returns the standard error shape; log the real error server-side, never the API key or note content.
- Enable Workers Logs. Log: route, status, user id, duration, AI feature name, character counts. Do **not** log note bodies or prompts.
- Frontend: show a toast for `RATE_LIMITED` with the reset time; for `UPSTREAM_AI` offer Retry.

---

## 12. Build, deploy, environments
- GitHub repo is connected to Cloudflare Pages. Build command: `npm run build` (builds `apps/web`); output dir `apps/web/dist`; functions directory `functions/`.
- `main` deploys to production; PRs get preview deployments.
- Apply migrations with `wrangler d1 migrations apply e-note-db` (remote). Keep a separate D1 database and R2 bucket for preview if possible.
- Local dev: `wrangler pages dev` with `--d1` and `--r2` local bindings and a `.dev.vars` file (gitignored) holding secrets.
- Google OAuth redirect URIs to register: `<APP_ORIGIN>/api/auth/callback` plus the local dev equivalent.

---

## 13. Build order (milestones, not a schedule)

1. **Scaffold:** repo, Vite app, Hono entry, `wrangler.toml`, D1 and R2 bindings, migrations, first deploy through GitHub. Health route `/api/health` returns OK in production.
2. **Auth:** OAuth, sessions, `/api/me`, login page, role handling via `ADMIN_EMAILS`.
3. **Notes API:** CRUD, R2 write-ordering, permission checks, list/search/pagination.
4. **Study home + note view + editor (no AI):** end-to-end create, edit, view, public/private working.
5. **AI foundation:** Gemini client, SSE helper (server and client), guardrails, usage tracking, `/summarize` as the first feature to prove the pipeline.
6. **AI viewer:** explain, ask.
7. **AI editor:** rewrite with accept/reject, generate (outline then draft), meta.
8. **Admin panel:** users, notes moderation, stats.
9. **Hardening:** CSP, sanitization audit, rate-limit tests, error states, mobile pass.
10. **Phase 2:** flashcards, quiz, ask-my-notes.

Do not start a milestone until the previous one's acceptance checks pass.

---

## 14. Acceptance criteria (definition of done for the MVP)

**Auth**
- [ ] Signing in with Google creates a user and a session; signing out invalidates it.
- [ ] A banned user cannot sign in and existing sessions stop working.
- [ ] An email listed in `ADMIN_EMAILS` becomes an admin.

**Notes and permissions**
- [ ] A private note returns `404` to any other user and to anonymous requests, including via AI routes.
- [ ] A public note is readable without login; an unpublished one is not.
- [ ] No direct public URL to R2 content exists.
- [ ] Update and delete by a non-owner fail.
- [ ] Failed D1 write after an R2 write does not corrupt existing notes.

**AI**
- [ ] Tokens visibly stream into the UI as they arrive.
- [ ] Stop button cancels the upstream request.
- [ ] The 41st AI request in a day (default limit 40) returns `RATE_LIMITED`.
- [ ] Oversize input is rejected before any Gemini call.
- [ ] Rewrite never modifies the note without the user pressing Accept.
- [ ] `GEMINI_API_KEY` is not present in any client bundle, response, or log.

**Security**
- [ ] A note containing `<script>` or `onerror` payloads renders inert.
- [ ] Mutating requests without the CSRF header or a matching `Origin` are rejected.

**Admin**
- [ ] Admin can ban a user, unpublish a public note, and see usage stats. Non-admins get `403` on all admin routes.

---

## 15. Open assumptions (flag in the PR)
1. Frontend framework is Vite + React + TypeScript.
2. Gemini model name `gemini-2.5-flash` is a placeholder; confirm the current recommended model.
3. Workers plan (Free vs Paid) is unknown; the design works on both, but Phase 2 ask-my-notes may need Paid.
4. 500-note and 200 KB-per-note caps are defaults and can be tuned.
5. Daily AI limit of 40 per user is a default.
