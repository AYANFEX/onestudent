import React, { useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { ChevronLeft, ChevronRight, BookOpen, Layers, Printer, FileText } from 'lucide-react';

export interface NotebookPaperProps {
  title: string;
  content: string;
  updatedAt?: number;
  linesPerPage?: number;
  charsPerLine?: number;
  paperType?: 'ruled' | 'grid' | 'blank';
  onTextSelect?: (selectedText: string) => void;
  className?: string;
}

/**
 * Preprocesses custom notebook tokens into HTML-styled markup
 */
export function preprocessNotebookTokens(text: string): string {
  if (!text) return '';
  let processed = text;

  // 1. ::pen[color]{text}
  processed = processed.replace(/::pen\[(blue|red|green|purple|black|gold)\]\{([^}]+)\}/gi, (_, color, content) => {
    return `<span class="notebook-pen-${color.toLowerCase()}">${content}</span>`;
  });

  // 2. ::font[family]{text}
  processed = processed.replace(/::font\[(handwriting|classic|serif|mono)\]\{([^}]+)\}/gi, (_, font, content) => {
    return `<span class="notebook-font-${font.toLowerCase()}">${content}</span>`;
  });

  // 3. ::highlighter[color]{text} or ::highlighter{text}
  processed = processed.replace(/::highlighter(?:\[(yellow|pink|green|blue|orange)\])?\{([^}]+)\}/gi, (_, color, content) => {
    const c = color ? color.toLowerCase() : 'yellow';
    return `<span class="notebook-highlighter-${c}">${content}</span>`;
  });

  // 4. ::margin-note{text}
  processed = processed.replace(/::margin-note\{([^}]+)\}/gi, (_, content) => {
    return `<div class="notebook-margin-note font-sans">📌 <strong>Note:</strong> ${content}</div>`;
  });

  // 5. {color=blue font=classic}text or {color:blue, font:classic}text
  processed = processed.replace(/\{color[:=]([a-z]+)\s*(?:,?\s*font[:=]([a-z]+))?\}([^}\n]+)/gi, (_, color, font, content) => {
    const classes = [];
    if (color) classes.push(`notebook-pen-${color.toLowerCase()}`);
    if (font) classes.push(`notebook-font-${font.toLowerCase()}`);
    return `<span class="${classes.join(' ')}">${content}</span>`;
  });

  return processed;
}

/**
 * Strips markup syntax tokens so character count measuring reflects visible text length
 */
export function stripNotebookTokensForMeasuring(text: string): string {
  if (!text) return '';
  return text
    .replace(/::pen\[[a-z]+\]\{([^}]+)\}/gi, '$1')
    .replace(/::font\[[a-z]+\]\{([^}]+)\}/gi, '$1')
    .replace(/::highlighter(?:\[[a-z]+\])?\{([^}]+)\}/gi, '$1')
    .replace(/::margin-note\{([^}]+)\}/gi, '$1')
    .replace(/\{color[:=][a-z]+\s*(?:,?\s*font[:=][a-z]+)?\}([^}\n]+)/gi, '$1');
}

/**
 * Paginate content into discrete pages based on lines per page and character wrapping limits
 */
export function paginateContent(text: string, linesPerPage: number = 24, charsPerLine: number = 65): string[] {
  if (!text || text.trim() === '') return [''];

  const rawParagraphs = text.split('\n');
  const pages: string[] = [];
  let currentLines: string[] = [];
  let currentLineCount = 0;

  for (const para of rawParagraphs) {
    if (para.trim() === '') {
      currentLines.push('');
      currentLineCount += 1;
    } else {
      // Split long paragraph into soft wrapped lines based on visible text length
      const words = para.split(' ');
      let lineBuffer = '';
      let visibleLineBuffer = '';

      for (const word of words) {
        const cleanWord = stripNotebookTokensForMeasuring(word);
        if ((visibleLineBuffer + ' ' + cleanWord).trim().length <= charsPerLine) {
          lineBuffer = (lineBuffer + ' ' + word).trim();
          visibleLineBuffer = (visibleLineBuffer + ' ' + cleanWord).trim();
        } else {
          currentLines.push(lineBuffer);
          currentLineCount += 1;
          lineBuffer = word;
          visibleLineBuffer = cleanWord;

          if (currentLineCount >= linesPerPage) {
            pages.push(currentLines.join('\n'));
            currentLines = [];
            currentLineCount = 0;
          }
        }
      }

      if (lineBuffer) {
        currentLines.push(lineBuffer);
        currentLineCount += 1;
      }
    }

    if (currentLineCount >= linesPerPage) {
      pages.push(currentLines.join('\n'));
      currentLines = [];
      currentLineCount = 0;
    }
  }

  if (currentLines.length > 0) {
    pages.push(currentLines.join('\n'));
  }

  return pages.length > 0 ? pages : [''];
}

export const NotebookPaper: React.FC<NotebookPaperProps> = ({
  title,
  content,
  updatedAt,
  linesPerPage: defaultLinesPerPage = 22,
  charsPerLine: defaultCharsPerLine = 65,
  paperType: defaultPaperType = 'ruled',
  onTextSelect,
  className = '',
}) => {
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [linesPerPage, setLinesPerPage] = useState(defaultLinesPerPage);
  const [charsPerLine, setCharsPerLine] = useState(defaultCharsPerLine);
  const [paperType, setPaperType] = useState<'ruled' | 'grid' | 'blank'>(defaultPaperType);
  const [showAllPagesPrint, setShowAllPagesPrint] = useState(false);

  // Process tokens and paginate
  const processedText = useMemo(() => preprocessNotebookTokens(content), [content]);
  const pages = useMemo(
    () => paginateContent(processedText, linesPerPage, charsPerLine),
    [processedText, linesPerPage, charsPerLine]
  );

  const totalPages = pages.length;
  const safePageIndex = Math.min(currentPageIndex, totalPages - 1);

  // Render HTML for current page
  const currentPageHtml = useMemo(() => {
    const rawMarkdown = pages[safePageIndex] || '';
    const rawHtml = marked.parse(rawMarkdown, { async: false }) as string;
    return DOMPurify.sanitize(rawHtml, {
      ALLOWED_TAGS: [
        'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'ul', 'ol', 'li',
        'code', 'pre', 'strong', 'em', 'del', 'blockquote', 'hr', 'br',
        'table', 'thead', 'tbody', 'tr', 'th', 'td', 'span', 'div', 'img'
      ],
      ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'class', 'target', 'rel', 'style'],
    });
  }, [pages, safePageIndex]);

  const handleMouseUp = () => {
    if (!onTextSelect) return;
    const selection = window.getSelection();
    if (selection && selection.toString().trim()) {
      onTextSelect(selection.toString().trim());
    }
  };

  const handlePrint = () => {
    setShowAllPagesPrint(true);
    setTimeout(() => {
      window.print();
      setShowAllPagesPrint(false);
    }, 300);
  };

  const formattedDate = updatedAt
    ? new Date(updatedAt * 1000).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : new Date().toLocaleDateString();

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Notebook Controls Bar */}
      <div className="no-print bg-amber-50/80 border border-amber-200/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-amber-900">
          <span className="flex items-center gap-1.5 font-bold">
            <BookOpen className="w-4 h-4 text-amber-600" />
            <span>Notebook Settings:</span>
          </span>

          {/* Paper Type Selector */}
          <div className="flex items-center bg-white border border-amber-200 rounded-lg p-0.5">
            {(['ruled', 'grid', 'blank'] as const).map((type) => (
              <button
                key={type}
                onClick={() => setPaperType(type)}
                className={`px-2.5 py-1 rounded text-[11px] capitalize transition-all ${
                  paperType === type
                    ? 'bg-amber-600 text-white font-bold shadow-xs'
                    : 'text-amber-800 hover:bg-amber-50'
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          {/* Lines Per Page */}
          <div className="flex items-center gap-1 bg-white border border-amber-200 rounded-lg px-2 py-1 text-[11px]">
            <label htmlFor="lines-per-page-select" className="text-amber-700 font-medium">Lines/Page:</label>
            <select
              id="lines-per-page-select"
              aria-label="Lines per page"
              value={linesPerPage}
              onChange={(e) => setLinesPerPage(Number(e.target.value))}
              className="bg-transparent font-bold text-amber-900 focus:outline-none"
            >
              <option value={15}>15</option>
              <option value={20}>20</option>
              <option value={24}>24</option>
              <option value={30}>30</option>
            </select>
          </div>

          {/* Chars Per Line */}
          <div className="flex items-center gap-1 bg-white border border-amber-200 rounded-lg px-2 py-1 text-[11px]">
            <label htmlFor="chars-per-line-select" className="text-amber-700 font-medium">Chars/Line:</label>
            <select
              id="chars-per-line-select"
              aria-label="Characters per line"
              value={charsPerLine}
              onChange={(e) => setCharsPerLine(Number(e.target.value))}
              className="bg-transparent font-bold text-amber-900 focus:outline-none"
            >
              <option value={50}>50</option>
              <option value={65}>65</option>
              <option value={80}>80</option>
              <option value={100}>100</option>
            </select>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors shadow-xs"
            title="Export Notebook Page / Print PDF"
          >
            <Printer className="w-3.5 h-3.5 text-amber-700" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* Main Notebook Physical Sheet */}
      <div className="relative mx-auto max-w-4xl shadow-xl rounded-2xl overflow-hidden border border-amber-200/80 bg-amber-50/20">
        {/* Left Wire Spiral Binder Rings (Desktop & Tablet) */}
        <div className="absolute left-0 top-0 bottom-0 w-8 z-20 flex flex-col justify-between py-6 pointer-events-none select-none bg-gradient-to-r from-slate-200 via-slate-100 to-transparent border-r border-slate-300/60">
          {Array.from({ length: 14 }).map((_, i) => (
            <div key={i} className="w-6 h-3 bg-gradient-to-r from-slate-400 via-slate-200 to-slate-400 rounded-full shadow-sm -ml-2 border border-slate-500/50" />
          ))}
        </div>

        {/* Paper Sheet Container */}
        <div
          onMouseUp={handleMouseUp}
          className={`notebook-page pl-12 pr-8 pt-8 pb-10 min-h-[680px] relative transition-all duration-200 ${
            paperType === 'ruled'
              ? 'bg-notebook-ruled'
              : paperType === 'grid'
              ? 'bg-notebook-grid'
              : 'bg-notebook-blank'
          }`}
        >
          {/* Vertical Red Margin Line */}
          <div className="absolute left-20 top-0 bottom-0 w-0.5 bg-rose-300/80 pointer-events-none" />

          {/* Notebook Page Header Stamp */}
          <div className="flex items-center justify-between pb-4 mb-6 border-b-2 border-slate-300/70 pl-10">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 font-mono">
              <FileText className="w-3.5 h-3.5 text-amber-700" />
              <span className="truncate max-w-xs sm:max-w-md font-bold text-slate-800">{title}</span>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold text-slate-500">
              <span>Date: <strong className="text-slate-800">{formattedDate}</strong></span>
              <span className="bg-amber-100 text-amber-900 px-2 py-0.5 rounded font-mono font-bold">
                Page {safePageIndex + 1} / {totalPages}
              </span>
            </div>
          </div>

          {/* Notebook Page Body Content */}
          <div className="pl-10 text-slate-900 leading-relaxed min-h-[520px]">
            <div
              className={`prose max-w-none font-sans text-slate-800 ${
                paperType === 'ruled' ? 'notebook-ruled-text' : ''
              }`}
              dangerouslySetInnerHTML={{ __html: currentPageHtml }}
            />
          </div>

          {/* Page Footer */}
          <div className="mt-8 pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-400 pl-10 font-mono">
            <span>Onestudent Notebook Engine</span>
            <span>Lines: {linesPerPage} | Chars: {charsPerLine}</span>
          </div>
        </div>
      </div>

      {/* Page Navigation Controls */}
      {totalPages > 1 && (
        <div className="no-print bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center justify-between max-w-4xl mx-auto">
          <button
            onClick={() => setCurrentPageIndex((prev) => Math.max(0, prev - 1))}
            disabled={safePageIndex === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 text-slate-700 disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous Page</span>
          </button>

          {/* Page Selector Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto px-2">
            {pages.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setCurrentPageIndex(idx)}
                className={`w-8 h-8 rounded-xl text-xs font-bold transition-all ${
                  safePageIndex === idx
                    ? 'bg-amber-600 text-white shadow-sm scale-105'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <button
            onClick={() => setCurrentPageIndex((prev) => Math.min(totalPages - 1, prev + 1))}
            disabled={safePageIndex === totalPages - 1}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 text-slate-700 disabled:opacity-40 transition-colors"
          >
            <span>Next Page</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
