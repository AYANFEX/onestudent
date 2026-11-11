import React from 'react';
import { Link } from 'react-router-dom';
import { NoteMetadata } from '../types';
import { Globe, Lock, Clock, Tag, FileText } from 'lucide-react';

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
    <div className="group bg-white rounded-xl border border-slate-200/80 hover:border-sky-300 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col justify-between overflow-hidden">
      <div className="p-5">
        {/* Header: Title and Visibility Badge */}
        <div className="flex items-start justify-between gap-3 mb-2">
          <Link
            to={`/n/${note.id}`}
            className="font-bold text-lg text-slate-900 group-hover:text-sky-600 transition-colors line-clamp-2 leading-snug"
          >
            {note.title || 'Untitled Note'}
          </Link>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0 border ${
              note.visibility === 'public'
                ? 'bg-sky-50 text-sky-700 border-sky-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {note.visibility === 'public' ? (
              <>
                <Globe className="w-3 h-3" /> Public
              </>
            ) : (
              <>
                <Lock className="w-3 h-3" /> Private
              </>
            )}
          </span>
        </div>

        {/* Excerpt */}
        <p className="text-slate-600 text-sm line-clamp-3 mb-4 leading-relaxed">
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
                className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-800 transition-colors"
              >
                <Tag className="w-2.5 h-2.5 text-sky-500" />
                <span>{tag}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <div className="flex items-center gap-1">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>Updated {formattedDate}</span>
        </div>
        <div className="flex items-center gap-1 text-slate-400">
          <FileText className="w-3.5 h-3.5" />
          <span>{(note.size / 1024).toFixed(1)} KB</span>
        </div>
      </div>
    </div>
  );
};
