import React, { useState, useEffect } from 'react';
import { useAuth } from '../lib/auth';
import { apiFetch } from '../lib/api';
import { NoteMetadata } from '../types';
import { NoteCard } from '../components/NoteCard';
import { Search, Plus, Sparkles, BookOpen, Globe, Lock, Filter, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

export const Home: React.FC = () => {
  const { user } = useAuth();

  const [scope, setScope] = useState<'mine' | 'public'>(user ? 'mine' : 'public');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const [notes, setNotes] = useState<NoteMetadata[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Sync scope if user signs in/out
  useEffect(() => {
    if (!user && scope === 'mine') {
      setScope('public');
    }
  }, [user]);

  const loadNotes = async (isReset = true, cursor?: string) => {
    if (isReset) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    try {
      const params = new URLSearchParams();
      params.set('scope', scope);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (selectedTag) params.set('tag', selectedTag);
      if (cursor) params.set('cursor', cursor);
      params.set('limit', '12');

      const data = await apiFetch<{ items: NoteMetadata[]; nextCursor: string | null }>(
        `/api/notes?${params.toString()}`
      );

      if (isReset) {
        setNotes(data.items);
      } else {
        setNotes((prev) => [...prev, ...data.items]);
      }
      setNextCursor(data.nextCursor);
    } catch (err) {
      console.error('Failed to load notes:', err);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    loadNotes(true);
  }, [scope, selectedTag]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadNotes(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Hero Banner */}
      <div className="bg-gradient-to-b from-sky-100/70 via-sky-50/40 to-slate-50 border-b border-sky-100 py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 text-center md:text-left">
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
              Study Smarter with <span className="text-sky-600">AI Power</span>
            </h1>
            <p className="text-slate-600 text-sm sm:text-base max-w-xl">
              Organize Markdown notes, generate outlines, summarize lengthy topics, and ask questions directly against your study materials.
            </p>
          </div>

          {user ? (
            <Link
              to="/new"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-white bg-sky-500 hover:bg-sky-600 shadow-md shadow-sky-500/25 hover:shadow-lg transition-all active:scale-95 shrink-0"
            >
              <Plus className="w-5 h-5" />
              <span>Create New Note</span>
            </Link>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-sky-800 bg-white hover:bg-sky-50 border border-sky-200 shadow-sm transition-all shrink-0"
            >
              <Sparkles className="w-5 h-5 text-sky-500" />
              <span>Get Started Free</span>
            </Link>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {/* Navigation Tabs and Search Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 mb-8">
          {/* Scope Tabs */}
          <div className="flex p-1 bg-white border border-slate-200 rounded-xl shadow-sm self-start">
            {user && (
              <button
                onClick={() => setScope('mine')}
                className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                  scope === 'mine'
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>My Notes</span>
              </button>
            )}

            <button
              onClick={() => setScope('public')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                scope === 'public'
                  ? 'bg-sky-500 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Public Feed</span>
            </button>
          </div>

          {/* Search Form */}
          <form onSubmit={handleSearchSubmit} className="flex gap-2 flex-1 max-w-md">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes by title or tags..."
                className="w-full pl-10 pr-4 py-2 text-xs bg-white border border-slate-200 rounded-xl shadow-sm focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100 transition-all"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 font-semibold text-xs rounded-xl transition-colors"
            >
              Search
            </button>
          </form>
        </div>

        {/* Selected Tag Filter Banner */}
        {selectedTag && (
          <div className="flex items-center justify-between p-3 mb-6 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-900">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-sky-600" />
              <span>
                Filtered by tag: <strong className="font-bold">#{selectedTag}</strong>
              </span>
            </div>
            <button
              onClick={() => setSelectedTag(null)}
              className="font-bold text-sky-700 hover:text-sky-900 underline"
            >
              Clear Filter
            </button>
          </div>
        )}

        {/* Grid List of Notes */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="bg-white rounded-xl border border-slate-200 p-5 h-48 animate-pulse space-y-4"
              >
                <div className="h-5 bg-slate-100 rounded w-3/4"></div>
                <div className="space-y-2">
                  <div className="h-3 bg-slate-100 rounded w-full"></div>
                  <div className="h-3 bg-slate-100 rounded w-5/6"></div>
                  <div className="h-3 bg-slate-100 rounded w-2/3"></div>
                </div>
              </div>
            ))}
          </div>
        ) : notes.length > 0 ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {notes.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  onTagClick={(tag) => setSelectedTag(tag)}
                />
              ))}
            </div>

            {/* Load More Pagination */}
            {nextCursor && (
              <div className="mt-10 text-center">
                <button
                  onClick={() => loadNotes(false, nextCursor)}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-white hover:bg-sky-50 border border-sky-200 text-sky-700 font-semibold text-xs rounded-xl shadow-sm hover:shadow transition-all disabled:opacity-50"
                >
                  {loadingMore ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-sky-600" />
                      <span>Loading...</span>
                    </>
                  ) : (
                    <span>Load More Notes</span>
                  )}
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center max-w-md mx-auto my-12 space-y-3">
            <BookOpen className="w-12 h-12 text-sky-300 mx-auto" />
            <h3 className="font-bold text-lg text-slate-800">No notes found</h3>
            <p className="text-slate-500 text-xs leading-relaxed">
              {scope === 'mine'
                ? "You haven't created any notes yet. Click below to start your study notebook!"
                : 'No public study notes found matching your search criteria.'}
            </p>
            {scope === 'mine' && (
              <div className="pt-2">
                <Link
                  to="/new"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-sky-500 text-white font-semibold text-xs rounded-lg shadow-sm hover:bg-sky-600 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create First Note</span>
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
