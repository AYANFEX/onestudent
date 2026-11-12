export interface Env {
  DB: D1Database;
  NOTES: R2Bucket;
  ASSETS?: Fetcher;
  GEMINI_API_KEY: string;
  GEMINI_MODEL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  SESSION_SECRET: string;
  ADMIN_EMAILS: string;
  APP_ORIGIN: string;
  AI_DAILY_LIMIT: string;
}

export type Role = 'user' | 'admin';
export type UserStatus = 'active' | 'banned';

export interface User {
  id: string;
  google_id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  role: Role;
  status: UserStatus;
  created_at: number;
}

export interface Session {
  id: string;
  user_id: string;
  expires_at: number;
  created_at: number;
}

export type Visibility = 'private' | 'public';
export type NoteStatus = 'active' | 'unpublished';

export interface NoteMetadata {
  id: string;
  owner_id: string;
  title: string;
  visibility: Visibility;
  tags: string[]; // parsed from JSON array
  excerpt: string;
  r2_key: string;
  size: number;
  status: NoteStatus;
  created_at: number;
  updated_at: number;
}

export interface NoteFile {
  version: 1;
  id: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface AiUsage {
  user_id: string;
  day: string; // YYYY-MM-DD
  count: number;
  input_chars: number;
  output_chars: number;
}

export interface AppVariables {
  user: User | null;
  session: Session | null;
}

export interface ApiErrorResponse {
  error: {
    code: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION' | 'RATE_LIMITED' | 'TOO_LARGE' | 'UPSTREAM_AI' | 'INTERNAL';
    message: string;
  };
}
