import React from 'react';
import { Link } from 'react-router-dom';
import { NoteMetadata } from '../types';
import { Globe, Lock, Clock, Tag, FileText, BookOpen } from 'lucide-react';

interface NoteCardProps {
  note: NoteMetadata;
  onTagClick?: (tag: string) => void;
}

export const NoteCard: React.FC<NoteCardProps> = ({ note, onTagClick }) => {
  const formattedDate = new Date(note.updated_at * 1000).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="group relative bg-[#fdfbf7] rounded-2xl border border-amber-200/80 hover:border-amber-400 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between overflow-hidden">
      {/* Top Wire Spiral Binder Rings Accent */}
      <div className="absolute top-0 left-0 right-0 h-4 bg-amber-100/50 border-b border-amber-200/60 flex justify-around items-center px-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="w-2.5 h-2 bg-slate-400/80 rounded-t-full shadow-xs" />
        ))}
      </div>

      <div className="p-6 pt-7 relative">
        {/* Header: Title and Visibility Badge */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <Link
            to={`/n/${note.id}`}
            className="font-bold text-lg text-slate-900 group-hover:text-amber-700 transition-colors line-clamp-2 leading-snug font-serif"
          >
            {note.title || 'Untitled Note'}
          </Link>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0 border ${
              note.visibility === 'public'
                ? 'bg-amber-100/80 text-amber-900 border-amber-300'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {note.visibility === 'public' ? (
              <>
                <Globe className="w-3 h-3 text-amber-700" /> Public
              </>
            ) : (
              <>
                <Lock className="w-3 h-3 text-slate-500" /> Private
              </>
            )}
          </span>
        </div>

        {/* Excerpt with notebook subtle lines */}
        <p className="text-slate-700 text-sm line-clamp-3 mb-4 leading-relaxed bg-notebook-ruled p-2.5 rounded-xl border border-slate-200/60 font-sans">
          {note.excerpt || 'No summary available for this note.'}
        </p>

        {/* Tag List */}
        {note.tags && note.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {note.tags.map((tag) => (
              <button
                key={tag}
                onClick={(e) => {
                  e.preventDefault();
                  onTagClick?.(tag);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md bg-amber-100/70 hover:bg-amber-200 text-amber-900 border border-amber-200/80 transition-colors"
              >
                <Tag className="w-2.5 h-2.5 text-amber-600" />
                <span>#{tag}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="px-6 py-3 bg-amber-50/70 border-t border-amber-200/60 flex items-center justify-between text-xs text-slate-600 font-mono">
        <div className="flex items-center gap-1">
          <Clock className="w-3.5 h-3.5 text-amber-700" />
          <span>{formattedDate}</span>
        </div>
        <div className="flex items-center gap-1 text-slate-500">
          <BookOpen className="w-3.5 h-3.5 text-amber-600" />
          <span>{(note.size / 1024).toFixed(1)} KB</span>
        </div>
      </div>
    </div>
  );
};
