import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/Toast';
import { NoteMetadata } from '../types';
import { NotebookPaper } from '../components/NotebookPaper';
import { AiPanel } from '../components/AiPanel';
import {
  ArrowLeft,
  Edit,
  Trash2,
  Sparkles,
  Globe,
  Lock,
  Calendar,
  Tag,
  BookOpen,
} from 'lucide-react';

export const NoteView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [note, setNote] = useState<NoteMetadata | null>(null);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isAiPanelOpen, setIsAiPanelOpen] = useState(false);
  const [selectedText, setSelectedText] = useState<string>('');

  useEffect(() => {
    const fetchNote = async () => {
      if (!id) return;
      setLoading(true);
      try {
        const data = await apiFetch<{ note: NoteMetadata; content: string }>(`/api/notes/${id}`);
        setNote(data.note);
        setContent(data.content);
      } catch (err: any) {
        if (err.status === 404) {
          setError('Note not found or you do not have permission to view it.');
        } else {
          setError(err.message || 'Failed to load note.');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchNote();
  }, [id]);

  const handleDelete = async () => {
    if (!note || !window.confirm('Are you sure you want to delete this note?')) return;
    try {
      await apiFetch(`/api/notes/${note.id}`, { method: 'DELETE' });
      showToast({ type: 'success', message: 'Note deleted successfully.' });
      navigate('/');
    } catch (err: any) {
      showToast({ type: 'error', message: err.message || 'Failed to delete note.' });
    }
  };

  const handleTextSelect = (selection: string) => {
    if (selection.trim()) {
      setSelectedText(selection.trim());
      setIsAiPanelOpen(true);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 animate-pulse space-y-6">
        <div className="h-6 bg-slate-200 rounded w-1/4"></div>
        <div className="h-10 bg-slate-200 rounded w-3/4"></div>
        <div className="h-64 bg-slate-100 rounded-xl"></div>
      </div>
    );
  }

  if (error || !note) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h2 className="text-2xl font-bold text-slate-800">Note Not Found</h2>
        <p className="text-slate-600 text-sm">{error || 'Unable to view this note.'}</p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 bg-sky-500 text-white font-semibold text-xs rounded-lg hover:bg-sky-600 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return Home</span>
        </Link>
      </div>
    );
  }

  const isOwner = user && user.id === note.owner_id;
  const isAdmin = user && user.role === 'admin';
  const canEdit = isOwner;
  const canDelete = isOwner || isAdmin;

  const formattedDate = new Date(note.updated_at * 1000).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Top Header Bar */}
      <div className="bg-white border-b border-sky-100 sticky top-16 z-30 shadow-xs">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-sky-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Notes</span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsAiPanelOpen(!isAiPanelOpen)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all shadow-sm ${
                isAiPanelOpen
                  ? 'bg-sky-600 text-white shadow-sky-500/20'
                  : 'bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>AI Assistant</span>
            </button>

            {canEdit && (
              <Link
                to={`/n/${note.id}/edit`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <Edit className="w-3.5 h-3.5" />
                <span>Edit</span>
              </Link>
            )}

            {canDelete && (
              <button
                onClick={handleDelete}
                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                title="Delete Note"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Note Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 sm:p-10 space-y-6">
          {/* Metadata banner */}
          <div className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                  note.visibility === 'public'
                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {note.visibility === 'public' ? (
                  <>
                    <Globe className="w-3 h-3" /> Public Note
                  </>
                ) : (
                  <>
                    <Lock className="w-3 h-3" /> Private Note
                  </>
                )}
              </span>

              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Calendar className="w-3.5 h-3.5" />
                <span>Updated {formattedDate}</span>
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 leading-tight">
              {note.title}
            </h1>

            {/* Tag List */}
            {note.tags && note.tags.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {note.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-100"
                  >
                    <Tag className="w-3 h-3 text-sky-500" />
                    <span>{tag}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Hint for AI selection */}
          <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-3 text-xs text-amber-900 flex items-center gap-2 shadow-xs">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Tip: Highlight/select text on any notebook page to open AI assistant for instant summaries, explanations, or Q&A!
            </span>
          </div>

          {/* Notebook Paper Body Content */}
          <div className="pt-2">
            <NotebookPaper
              title={note.title}
              content={content}
              updatedAt={note.updated_at}
              onTextSelect={handleTextSelect}
            />
          </div>
        </div>
      </main>

      {/* AI Side Drawer */}
      <AiPanel
        noteId={note.id}
        selectedText={selectedText}
        onClearSelection={() => setSelectedText('')}
        isOpen={isAiPanelOpen}
        onClose={() => setIsAiPanelOpen(false)}
      />
    </div>
  );
};
