export type Role = 'user' | 'admin';
export type UserStatus = 'active' | 'banned';

export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  role: Role;
  status: UserStatus;
}

export type Visibility = 'private' | 'public';
export type NoteStatus = 'active' | 'unpublished';

export interface NoteMetadata {
  id: string;
  owner_id: string;
  title: string;
  visibility: Visibility;
  tags: string[];
  excerpt: string;
  r2_key: string;
  size: number;
  status: NoteStatus;
  created_at: number;
  updated_at: number;
}

export interface NoteDetail {
  note: NoteMetadata;
  content: string;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
  };
}

export interface AdminUser {
  id: string;
  google_id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  role: Role;
  status: UserStatus;
  created_at: number;
}

export interface AdminNote extends NoteMetadata {
  owner_name: string;
  owner_email: string;
}

export interface AdminStats {
  usersCount: number;
  notes: {
    public: number;
    private: number;
  };
  aiUsage: {
    todayCalls: number;
    todayInputChars: number;
    todayOutputChars: number;
    last7DaysCalls: number;
  };
  topUsers: Array<{
    id: string;
    name: string;
    email: string;
    avatar_url: string | null;
    total_calls: number;
    total_chars: number;
  }>;
}
