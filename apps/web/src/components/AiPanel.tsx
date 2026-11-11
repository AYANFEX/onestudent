import React, { useState, useRef } from 'react';
import { streamPost } from '../lib/sse';
import { useAuth } from '../lib/auth';
import { useToast } from './Toast';
import { Sparkles, Square, Copy, Check, MessageSquare, BookOpen, HelpCircle, X } from 'lucide-react';
import { MarkdownView } from './MarkdownView';

interface AiPanelProps {
  noteId: string;
  selectedText?: string;
  onClearSelection?: () => void;
  isOpen: boolean;
  onClose: () => void;
}

export const AiPanel: React.FC<AiPanelProps> = ({
  noteId,
  selectedText,
  onClearSelection,
  isOpen,
  onClose,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'summarize' | 'explain' | 'ask'>('summarize');
  const [style, setStyle] = useState<'short' | 'bullets' | 'tldr'>('short');
  const [level, setLevel] = useState<'simple' | 'detailed'>('simple');
  const [question, setQuestion] = useState('');

  const [streamingText, setStreamingText] = useState('');
  const [statusStep, setStatusStep] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
    setStatusStep(null);
  };

  const handleGenerate = async (overrideTab?: 'summarize' | 'explain' | 'ask') => {
    if (!user) {
      showToast({ type: 'info', title: 'Sign In Required', message: 'Please sign in with Google to use AI features.' });
      return;
    }

    stopGeneration();
    setStreamingText('');
    setIsGenerating(true);
    setStatusStep('thinking');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const currentTab = overrideTab || activeTab;
    let endpoint = '/api/ai/summarize';
    let payload: any = { noteId };

    if (currentTab === 'summarize') {
      endpoint = '/api/ai/summarize';
      payload.style = style;
    } else if (currentTab === 'explain') {
      endpoint = '/api/ai/explain';
      payload.level = level;
      if (selectedText) {
        payload.selection = selectedText;
      }
    } else if (currentTab === 'ask') {
      if (!question.trim()) {
        showToast({ type: 'error', message: 'Please enter a question to ask.' });
        setIsGenerating(false);
        setStatusStep(null);
        return;
      }
      endpoint = '/api/ai/ask';
      payload.question = question.trim();
    }

    await streamPost(endpoint, payload, {
      signal: controller.signal,
      onStatus: (step) => setStatusStep(step),
      onToken: (token) => {
        setStatusStep(null);
        setStreamingText((prev) => prev + token);
      },
      onDone: () => {
        setIsGenerating(false);
        setStatusStep(null);
      },
      onError: (err) => {
        setIsGenerating(false);
        setStatusStep(null);
        showToast({
          type: 'error',
          title: err.code === 'RATE_LIMITED' ? 'Daily Limit Reached' : 'AI Request Failed',
          message: err.message,
        });
      },
    });
  };

  const handleCopy = () => {
    if (!streamingText) return;
    navigator.clipboard.writeText(streamingText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-y-0 right-0 w-full sm:w-[420px] bg-white border-l border-sky-100 shadow-2xl z-50 flex flex-col transition-all">
      {/* Header */}
      <div className="p-4 border-b border-sky-100 flex items-center justify-between bg-sky-50/50">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-sky-500 rounded-lg text-white shadow-sm shadow-sky-500/20">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-sm">AI Study Assistant</h3>
            <p className="text-[11px] text-sky-700 font-medium">Powered by Gemini AI</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-100 p-1.5 bg-slate-50 gap-1">
        <button
          onClick={() => setActiveTab('summarize')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${
            activeTab === 'summarize'
              ? 'bg-white text-sky-700 shadow-sm border border-sky-100'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Summarize</span>
        </button>

        <button
          onClick={() => setActiveTab('explain')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${
            activeTab === 'explain'
              ? 'bg-white text-sky-700 shadow-sm border border-sky-100'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Explain</span>
        </button>

        <button
          onClick={() => setActiveTab('ask')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${
            activeTab === 'ask'
              ? 'bg-white text-sky-700 shadow-sm border border-sky-100'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Ask Note</span>
        </button>
      </div>

      {/* Options & Action area */}
      <div className="p-4 border-b border-slate-100 bg-white space-y-3">
        {selectedText && (
          <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-lg flex items-start justify-between gap-2 text-xs">
            <div className="line-clamp-2 text-sky-900">
              <strong className="font-semibold text-sky-700">Selected text:</strong> "{selectedText}"
            </div>
            <button
              onClick={onClearSelection}
              className="text-sky-600 hover:text-sky-900 shrink-0 font-medium"
            >
              Clear
            </button>
          </div>
        )}

        {activeTab === 'summarize' && (
          <div className="flex gap-2">
            {(['short', 'bullets', 'tldr'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setStyle(s)}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md border text-center capitalize transition-colors ${
                  style === s
                    ? 'bg-sky-50 border-sky-300 text-sky-700 font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                {s === 'tldr' ? 'TL;DR' : s}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'explain' && (
          <div className="flex gap-2">
            {(['simple', 'detailed'] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLevel(l)}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md border text-center capitalize transition-colors ${
                  level === l
                    ? 'bg-sky-50 border-sky-300 text-sky-700 font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'ask' && (
          <div className="space-y-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
              placeholder="Ask a question about this note..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
            />
          </div>
        )}

        <div className="flex gap-2 pt-1">
          {isGenerating ? (
            <button
              onClick={stopGeneration}
              className="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop Generating</span>
            </button>
          ) : (
            <button
              onClick={() => handleGenerate()}
              className="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold text-white bg-sky-500 hover:bg-sky-600 shadow-sm shadow-sky-500/20 rounded-lg transition-all"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{activeTab === 'ask' ? 'Ask Question' : `Generate ${activeTab}`}</span>
            </button>
          )}
        </div>
      </div>

      {/* Output Stream Section */}
      <div className="flex-1 p-4 overflow-y-auto bg-slate-50/50 space-y-3">
        {statusStep && (
          <div className="flex items-center gap-2 text-xs text-sky-700 font-medium p-3 bg-sky-50 border border-sky-200 rounded-xl animate-pulse">
            <Sparkles className="w-4 h-4 animate-spin text-sky-500" />
            <span>AI is thinking...</span>
          </div>
        )}

        {streamingText ? (
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm relative group">
            <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-100">
              <span className="text-[11px] font-bold text-sky-600 uppercase tracking-wider">
                Response Output
              </span>
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-sky-700 bg-slate-100 hover:bg-sky-50 rounded transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span className="text-emerald-600">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <MarkdownView content={streamingText} className="text-xs" />
          </div>
        ) : (
          !statusStep && (
            <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 p-6 space-y-2">
              <Sparkles className="w-8 h-8 text-sky-300" />
              <p className="text-xs font-medium text-slate-500">
                Select an AI action above to analyze or ask questions about this note.
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
};
