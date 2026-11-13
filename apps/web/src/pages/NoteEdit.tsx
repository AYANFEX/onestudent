import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { streamPost } from '../lib/sse';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/Toast';
import { NoteMetadata } from '../types';
import { TagInput } from '../components/TagInput';
import { MarkdownView } from '../components/MarkdownView';
import { NotebookPaper } from '../components/NotebookPaper';
import {
  ArrowLeft,
  Save,
  Eye,
  Edit3,
  Sparkles,
  Globe,
  Lock,
  Wand2,
  Check,
  X,
  FileText,
  ListOrdered,
  Square,
  HelpCircle,
  PenTool,
  Highlighter,
  Type,
  StickyNote,
} from 'lucide-react';

export const NoteEdit: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const isNew = !id;
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [tags, setTags] = useState<string[]>([]);

  const [mode, setMode] = useState<'write' | 'preview' | 'split'>('split');
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);

  // AI Editor state
  const [isAiSuggestingMeta, setIsAiSuggestingMeta] = useState(false);
  const [metaSuggestion, setMetaSuggestion] = useState<{ title: string; tags: string[] } | null>(null);

  // AI Rewrite state
  const [selectedTextToRewrite, setSelectedTextToRewrite] = useState('');
  const [rewriteMode, setRewriteMode] = useState<'improve' | 'shorten' | 'expand' | 'grammar' | 'tone'>('improve');
  const [rewriteTone, setRewriteTone] = useState('academic');
  const [rewriteOutput, setRewriteOutput] = useState('');
  const [isRewriting, setIsRewriting] = useState(false);

  // AI Generate state
  const [generateTopic, setGenerateTopic] = useState('');
  const [generateStage, setGenerateStage] = useState<'topic' | 'outline' | 'draft'>('topic');
  const [generatedOutline, setGeneratedOutline] = useState('');
  const [generatedDraft, setGeneratedDraft] = useState('');
  const [isGeneratingNote, setIsGeneratingNote] = useState(false);
  const [showGenerateModal, setShowGenerateModal] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Load existing note
  useEffect(() => {
    if (isNew) return;
    const fetchNote = async () => {
      try {
        const data = await apiFetch<{ note: NoteMetadata; content: string }>(`/api/notes/${id}`);
        setTitle(data.note.title);
        setContent(data.content);
        setVisibility(data.note.visibility);
        setTags(data.note.tags || []);
      } catch (err: any) {
        showToast({ type: 'error', message: err.message || 'Failed to load note' });
        navigate('/');
      } finally {
        setLoading(false);
      }
    };
    fetchNote();
  }, [id]);

  // Draft autosave to localStorage
  useEffect(() => {
    const key = isNew ? 'enote_draft_new' : `enote_draft_${id}`;
    if (isNew) {
      const saved = localStorage.getItem(key);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed.content && !content) setContent(parsed.content);
          if (parsed.title && !title) setTitle(parsed.title);
        } catch {}
      }
    }
  }, [id]);

  useEffect(() => {
    const key = isNew ? 'enote_draft_new' : `enote_draft_${id}`;
    const timer = setTimeout(() => {
      if (content || title) {
        localStorage.setItem(key, JSON.stringify({ title, content, visibility, tags }));
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [title, content, visibility, tags, id]);

  const handleSave = async () => {
    if (!title.trim()) {
      showToast({ type: 'error', message: 'Please enter a title for your note.' });
      return;
    }

    setSaving(true);
    try {
      if (isNew) {
        const res = await apiFetch<{ note: NoteMetadata }>('/api/notes', {
          method: 'POST',
          body: JSON.stringify({ title, content, visibility, tags }),
        });
        localStorage.removeItem('enote_draft_new');
        showToast({ type: 'success', message: 'Note created successfully!' });
        navigate(`/n/${res.note.id}`);
      } else {
        const res = await apiFetch<{ note: NoteMetadata }>(`/api/notes/${id}`, {
          method: 'PUT',
          body: JSON.stringify({ title, content, visibility, tags }),
        });
        localStorage.removeItem(`enote_draft_${id}`);
        showToast({ type: 'success', message: 'Note saved successfully!' });
        navigate(`/n/${res.note.id}`);
      }
    } catch (err: any) {
      showToast({ type: 'error', message: err.message || 'Failed to save note' });
    } finally {
      setSaving(false);
    }
  };

  // AI Meta: Suggest Title and Tags
  const handleSuggestMeta = async () => {
    if (!content.trim()) {
      showToast({ type: 'error', message: 'Add some content to your note first.' });
      return;
    }
    setIsAiSuggestingMeta(true);
    setMetaSuggestion(null);

    try {
      const res = await apiFetch<{ title: string; tags: string[] }>('/api/ai/meta', {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      setMetaSuggestion(res);
    } catch (err: any) {
      showToast({
        type: 'error',
        title: err.code === 'RATE_LIMITED' ? 'Daily Limit Reached' : 'AI Error',
        message: err.message || 'Failed to suggest title and tags',
      });
    } finally {
      setIsAiSuggestingMeta(false);
    }
  };

  const applyMetaSuggestion = () => {
    if (metaSuggestion) {
      setTitle(metaSuggestion.title);
      setTags(metaSuggestion.tags);
      setMetaSuggestion(null);
      showToast({ type: 'success', message: 'Applied AI suggested title and tags!' });
    }
  };

  // Selection detection for Rewrite toolbar
  const handleSelectText = () => {
    if (!textareaRef.current) return;
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;
    const text = content.substring(start, end);
    if (text.trim()) {
      setSelectedTextToRewrite(text);
      setRewriteOutput('');
    }
  };

  // AI Rewrite Stream
  const handleStreamRewrite = async () => {
    if (!selectedTextToRewrite.trim()) {
      showToast({ type: 'error', message: 'Please select text in the editor to rewrite.' });
      return;
    }

    setRewriteOutput('');
    setIsRewriting(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    await streamPost(
      '/api/ai/rewrite',
      {
        text: selectedTextToRewrite,
        mode: rewriteMode,
        tone: rewriteMode === 'tone' ? rewriteTone : undefined,
      },
      {
        signal: controller.signal,
        onToken: (t) => setRewriteOutput((prev) => prev + t),
        onDone: () => setIsRewriting(false),
        onError: (err) => {
          setIsRewriting(false);
          showToast({ type: 'error', message: err.message });
        },
      }
    );
  };

  // Accept Rewrite Suggestion
  const handleAcceptRewrite = () => {
    if (!textareaRef.current || !rewriteOutput) return;
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;

    const newContent =
      content.substring(0, start) + rewriteOutput + content.substring(end);
    setContent(newContent);
    setSelectedTextToRewrite('');
    setRewriteOutput('');
    showToast({ type: 'success', message: 'Accepted AI rewrite!' });
  };

  // AI Generate Topic (Stage 1: Outline, Stage 2: Draft)
  const handleGenerateOutline = async () => {
    if (!generateTopic.trim()) {
      showToast({ type: 'error', message: 'Please enter a topic to generate.' });
      return;
    }

    setGeneratedOutline('');
    setIsGeneratingNote(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    await streamPost(
      '/api/ai/generate',
      { topic: generateTopic, stage: 'outline' },
      {
        signal: controller.signal,
        onToken: (t) => setGeneratedOutline((prev) => prev + t),
        onDone: () => {
          setIsGeneratingNote(false);
          setGenerateStage('outline');
        },
        onError: (err) => {
          setIsGeneratingNote(false);
          showToast({ type: 'error', message: err.message });
        },
      }
    );
  };

  const handleGenerateDraft = async () => {
    setGeneratedDraft('');
    setIsGeneratingNote(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    await streamPost(
      '/api/ai/generate',
      { topic: generateTopic, stage: 'draft', outline: generatedOutline },
      {
        signal: controller.signal,
        onToken: (t) => setGeneratedDraft((prev) => prev + t),
        onDone: () => {
          setIsGeneratingNote(false);
          setGenerateStage('draft');
        },
        onError: (err) => {
          setIsGeneratingNote(false);
          showToast({ type: 'error', message: err.message });
        },
      }
    );
  };

  const handleAcceptDraft = () => {
    if (generatedDraft) {
      setContent(generatedDraft);
      if (!title) setTitle(generateTopic);
      setShowGenerateModal(false);
      setGenerateTopic('');
      setGeneratedOutline('');
      setGeneratedDraft('');
      setGenerateStage('topic');
      showToast({ type: 'success', message: 'Generated note inserted into editor!' });
    }
  };

  // Helper to insert notebook custom tokens at cursor position
  const insertNotebookToken = (prefix: string, suffix: string = '}') => {
    if (!textareaRef.current) return;
    const textarea = textareaRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.substring(start, end) || 'text';
    const replacement = `${prefix}${selected}${suffix}`;
    const newContent = content.substring(0, start) + replacement + content.substring(end);
    setContent(newContent);
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    }, 50);
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12 animate-pulse space-y-6">
        <div className="h-10 bg-slate-200 rounded w-1/3"></div>
        <div className="h-96 bg-slate-100 rounded-2xl"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Top sticky header */}
      <div className="bg-white border-b border-sky-100 sticky top-16 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-4">
          <Link
            to={isNew ? '/' : `/n/${id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-sky-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Cancel</span>
          </Link>

          <div className="flex items-center gap-2">
            {/* Suggest Title & Tags Button */}
            <button
              onClick={handleSuggestMeta}
              disabled={isAiSuggestingMeta}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-all disabled:opacity-50"
              title="AI suggest title and tags"
            >
              <Wand2 className="w-3.5 h-3.5 text-sky-600" />
              <span>{isAiSuggestingMeta ? 'Analyzing...' : 'Suggest Title & Tags'}</span>
            </button>

            {/* Generate Note from Topic Button */}
            <button
              onClick={() => setShowGenerateModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-all"
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-500" />
              <span>Generate Note</span>
            </button>

            {/* Save Button */}
            <button
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 shadow-sm shadow-sky-500/20 rounded-lg transition-all active:scale-95 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Note'}</span>
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {/* Suggested Meta Card */}
        {metaSuggestion && (
          <div className="mb-6 p-4 bg-sky-50 border border-sky-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeIn">
            <div className="space-y-1 text-xs">
              <span className="font-bold text-sky-700 flex items-center gap-1">
                <Sparkles className="w-4 h-4 text-sky-500" /> Suggested Note Metadata
              </span>
              <div>
                <strong className="text-slate-800">Title:</strong> "{metaSuggestion.title}"
              </div>
              <div className="flex flex-wrap gap-1 pt-1">
                <strong className="text-slate-800">Tags:</strong>
                {metaSuggestion.tags.map((t) => (
                  <span key={t} className="bg-sky-100 text-sky-800 px-2 py-0.5 rounded text-[11px] font-semibold">
                    #{t}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={applyMetaSuggestion}
                className="px-3 py-1.5 bg-sky-600 text-white font-semibold text-xs rounded-lg hover:bg-sky-700 transition-colors"
              >
                Apply Suggestion
              </button>
              <button
                onClick={() => setMetaSuggestion(null)}
                className="px-3 py-1.5 bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg hover:bg-slate-300 transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Metadata Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 mb-6 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            {/* Title Input */}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Note Title..."
              className="w-full text-2xl font-bold text-slate-900 border-none placeholder-slate-300 focus:outline-none focus:ring-0"
            />

            {/* Visibility Selector */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  visibility === 'private'
                    ? 'bg-white text-slate-800 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Private</span>
              </button>

              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  visibility === 'public'
                    ? 'bg-sky-500 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Public</span>
              </button>
            </div>
          </div>

          {/* Tags */}
          <TagInput tags={tags} onChange={setTags} />
        </div>

        {/* AI Selection Rewrite Bar */}
        {selectedTextToRewrite && (
          <div className="mb-6 p-4 bg-white border border-sky-200 rounded-2xl shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-bold text-sky-700 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-sky-500" /> AI Rewrite Selection Toolbar
              </span>
              <button
                onClick={() => {
                  setSelectedTextToRewrite('');
                  setRewriteOutput('');
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200 italic line-clamp-2">
              "{selectedTextToRewrite}"
            </div>

            <div className="flex flex-wrap gap-2 items-center">
              {(['improve', 'shorten', 'expand', 'grammar', 'tone'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setRewriteMode(m)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize border transition-all ${
                    rewriteMode === m
                      ? 'bg-sky-50 border-sky-300 text-sky-700'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {m}
                </button>
              ))}

              {rewriteMode === 'tone' && (
                <input
                  type="text"
                  value={rewriteTone}
                  onChange={(e) => setRewriteTone(e.target.value)}
                  placeholder="e.g. academic, persuasive"
                  className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg"
                />
              )}

              <button
                onClick={handleStreamRewrite}
                disabled={isRewriting}
                className="ml-auto px-4 py-1.5 bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs rounded-lg transition-colors disabled:opacity-50"
              >
                {isRewriting ? 'Rewriting...' : 'Rewrite Selection'}
              </button>
            </div>

            {/* Rewrite Diff / Suggestion Card */}
            {rewriteOutput && (
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <h4 className="text-xs font-bold text-slate-800">AI Suggested Text:</h4>
                <div className="p-3 bg-sky-50/70 border border-sky-200 rounded-xl text-xs text-slate-800 font-mono leading-relaxed whitespace-pre-wrap">
                  {rewriteOutput}
                </div>
                <div className="flex gap-2 justify-end">
                  <button
                    onClick={handleAcceptRewrite}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" /> Accept & Replace
                  </button>
                  <button
                    onClick={() => {
                      setRewriteOutput('');
                      setSelectedTextToRewrite('');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold text-xs rounded-lg transition-colors"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mode Selector & Editor Container */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col min-h-[550px]">
          {/* Mode Switcher */}
          <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-xl">
              <button
                onClick={() => setMode('write')}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg transition-all ${
                  mode === 'write' ? 'bg-sky-500 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Write</span>
              </button>

              <button
                onClick={() => setMode('preview')}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg transition-all ${
                  mode === 'preview' ? 'bg-sky-500 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Preview</span>
              </button>

              <button
                onClick={() => setMode('split')}
                className={`hidden md:flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg transition-all ${
                  mode === 'split' ? 'bg-sky-500 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>Split View</span>
              </button>
            </div>

            <span className="text-[11px] font-medium text-slate-400">
              Highlight text to trigger AI rewrite
            </span>
          </div>

          {/* Notebook Quick Formatting Tools */}
          <div className="px-4 py-2 bg-amber-50/80 border-b border-amber-200/80 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-amber-900 flex items-center gap-1 shrink-0 mr-1">
              <PenTool className="w-3.5 h-3.5 text-amber-700" />
              <span>Notebook Tools:</span>
            </span>

            {/* Ink Colors */}
            <div className="flex items-center gap-1 bg-white border border-amber-200 rounded-lg p-1">
              <button
                type="button"
                onClick={() => insertNotebookToken('::pen[blue]{')}
                className="px-2 py-0.5 text-blue-700 font-bold hover:bg-blue-50 rounded text-[11px]"
                title="Blue Ink"
              >
                Blue Pen
              </button>
              <button
                type="button"
                onClick={() => insertNotebookToken('::pen[red]{')}
                className="px-2 py-0.5 text-red-700 font-bold hover:bg-red-50 rounded text-[11px]"
                title="Red Ink"
              >
                Red Pen
              </button>
              <button
                type="button"
                onClick={() => insertNotebookToken('::pen[green]{')}
                className="px-2 py-0.5 text-green-700 font-bold hover:bg-green-50 rounded text-[11px]"
                title="Green Ink"
              >
                Green Pen
              </button>
            </div>

            {/* Highlighters */}
            <div className="flex items-center gap-1 bg-white border border-amber-200 rounded-lg p-1">
              <button
                type="button"
                onClick={() => insertNotebookToken('::highlighter[yellow]{')}
                className="px-2 py-0.5 bg-yellow-100 text-yellow-900 font-bold rounded text-[11px] hover:bg-yellow-200"
                title="Yellow Highlighter"
              >
                <Highlighter className="w-3 h-3 inline mr-1 text-yellow-700" />
                Highlight
              </button>
              <button
                type="button"
                onClick={() => insertNotebookToken('::highlighter[pink]{')}
                className="px-2 py-0.5 bg-pink-100 text-pink-900 font-bold rounded text-[11px] hover:bg-pink-200"
                title="Pink Highlighter"
              >
                Pink
              </button>
            </div>

            {/* Fonts */}
            <div className="flex items-center gap-1 bg-white border border-amber-200 rounded-lg p-1">
              <button
                type="button"
                onClick={() => insertNotebookToken('::font[handwriting]{')}
                className="px-2 py-0.5 text-amber-900 font-bold font-serif hover:bg-amber-100 rounded text-[11px]"
                title="Handwritten Script Font"
              >
                <Type className="w-3 h-3 inline mr-1 text-amber-700" />
                Handwriting
              </button>
              <button
                type="button"
                onClick={() => insertNotebookToken('::font[classic]{')}
                className="px-2 py-0.5 text-slate-800 font-bold hover:bg-slate-100 rounded text-[11px]"
                title="Classic Serif Font"
              >
                Classic
              </button>
            </div>

            {/* Margin Note */}
            <button
              type="button"
              onClick={() => insertNotebookToken('::margin-note{')}
              className="px-2.5 py-1 bg-amber-200/80 hover:bg-amber-300 text-amber-900 font-bold rounded-lg text-[11px] transition-colors"
              title="Sticky Margin Note Callout"
            >
              <StickyNote className="w-3 h-3 inline mr-1 text-amber-800" />
              Sticky Note
            </button>
          </div>

          {/* Textarea and Preview Area */}
          <div className="flex-1 flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-slate-200 min-h-[480px]">
            {(mode === 'write' || mode === 'split') && (
              <textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onSelect={handleSelectText}
                placeholder="Write your study note using Markdown or notebook tools... (# Heading, ::pen[blue]{blue text}, ::highlighter[yellow]{highlight}, etc.)"
                className="flex-1 p-6 text-sm text-slate-800 font-mono bg-transparent border-none resize-none focus:outline-none focus:ring-0 leading-relaxed"
              />
            )}

            {(mode === 'preview' || mode === 'split') && (
              <div className="flex-1 p-6 bg-amber-50/20 overflow-y-auto">
                <NotebookPaper
                  title={title || 'Untitled Note'}
                  content={content || '*Write your study note on the left to preview notebook paper formatting...*'}
                />
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Generate Note Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-sky-100 shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-sky-500" />
                <h3 className="font-bold text-slate-900 text-lg">Generate Note with AI</h3>
              </div>
              <button
                onClick={() => setShowGenerateModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {generateStage === 'topic' && (
              <div className="space-y-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Enter a topic or subject you want to study:
                </label>
                <input
                  type="text"
                  value={generateTopic}
                  onChange={(e) => setGenerateTopic(e.target.value)}
                  placeholder="e.g., Photosynthesis and Cellular Respiration"
                  className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                />
                <button
                  onClick={handleGenerateOutline}
                  disabled={isGeneratingNote}
                  className="w-full py-2.5 bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs rounded-xl shadow-sm transition-all disabled:opacity-50"
                >
                  {isGeneratingNote ? 'Generating Outline...' : 'Step 1: Generate Outline'}
                </button>
              </div>
            )}

            {(generateStage === 'outline' || generatedOutline) && (
              <div className="space-y-4">
                <h4 className="text-xs font-bold text-sky-700">Generated Outline:</h4>
                <textarea
                  value={generatedOutline}
                  onChange={(e) => setGeneratedOutline(e.target.value)}
                  rows={8}
                  className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl"
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleGenerateDraft}
                    disabled={isGeneratingNote}
                    className="flex-1 py-2.5 bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs rounded-xl transition-all disabled:opacity-50"
                  >
                    {isGeneratingNote ? 'Generating Full Note...' : 'Step 2: Generate Full Draft'}
                  </button>
                </div>
              </div>
            )}

            {generatedDraft && (
              <div className="space-y-4">
                <h4 className="text-xs font-bold text-emerald-700">Generated Draft Note:</h4>
                <div className="max-h-60 overflow-y-auto p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                  <MarkdownView content={generatedDraft} />
                </div>
                <button
                  onClick={handleAcceptDraft}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-all"
                >
                  Insert Draft Into Editor
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
