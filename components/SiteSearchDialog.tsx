import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SearchResult {
  id: string;
  type: 'page' | 'faq' | 'location';
  title: string;
  description: string;
  url: string;
  category: string;
}

interface SiteSearchDialogProps {
  isOpen: boolean;
  onClose: () => void;
  currentPath: string;
}

type SearchFilter = 'all' | 'pages' | 'faqs' | 'locations';

const filters: { value: SearchFilter; label: string; resultType?: SearchResult['type'] }[] = [
  { value: 'all', label: 'All results' },
  { value: 'pages', label: 'Pages', resultType: 'page' },
  { value: 'faqs', label: 'FAQs', resultType: 'faq' },
  { value: 'locations', label: 'Locations', resultType: 'location' },
];

const typeLabels: Record<SearchResult['type'], string> = {
  page: 'Page',
  faq: 'FAQ',
  location: 'Location',
};

const SiteSearchDialog: React.FC<SiteSearchDialogProps> = ({ isOpen, onClose, currentPath }) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const requestIdRef = useRef(0);
  const queryValue = query.trim();

  const search = useCallback(async (searchQuery: string, selectedFilter: SearchFilter) => {
    const requestId = ++requestIdRef.current;
    if (!searchQuery) {
      setResults([]);
      setLoading(false);
      setError('');
      setHasSearched(false);
      setActiveIndex(-1);
      return;
    }
    setLoading(true);
    setError('');
    setHasSearched(true);
    try {
      const response = await fetch('/api/site-search', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: searchQuery, type: selectedFilter }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Search is temporarily unavailable. Please try again.');
      if (requestId !== requestIdRef.current) return;
      setResults(Array.isArray(payload.results) ? payload.results : []);
      setActiveIndex(-1);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Search is temporarily unavailable. Please try again.');
      setResults([]);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    requestIdRef.current += 1;
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(dialogRef.current.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        )) as HTMLElement[];
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    requestIdRef.current += 1;
    if (!isOpen) return;
    if (queryValue.length === 1) {
      setResults([]);
      setLoading(false);
      setError('');
      setHasSearched(false);
      setActiveIndex(-1);
      return;
    }
    const timer = window.setTimeout(() => void search(queryValue, filter), queryValue ? 260 : 0);
    return () => window.clearTimeout(timer);
  }, [filter, isOpen, queryValue, search]);

  const shownResults = useMemo(() => {
    const selected = filters.find((item) => item.value === filter)?.resultType;
    return selected ? results.filter((result) => result.type === selected) : results;
  }, [filter, results]);

  const activateResult = (index: number) => {
    const result = shownResults[index];
    if (result) window.location.assign(result.url);
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && shownResults.length) {
      event.preventDefault();
      setActiveIndex((current) => Math.min(current + 1, shownResults.length - 1));
    } else if (event.key === 'ArrowUp' && shownResults.length) {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      activateResult(activeIndex);
    }
  };

  if (!isOpen) return null;

  const statusMessage = loading
    ? 'Searching IPT One pages.'
    : error
      ? error
      : queryValue.length === 1
        ? 'Enter at least two characters to search.'
      : hasSearched
        ? `${shownResults.length} ${shownResults.length === 1 ? 'result' : 'results'} found.`
        : 'Enter a service, term or place to search.';

  return (
    createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-[#09263d]/55 px-0 pt-0 backdrop-blur-[3px] sm:items-center sm:px-5 sm:py-8"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ipt-search-title"
        className="flex max-h-[100dvh] min-h-[min(680px,100dvh)] w-full flex-col overflow-hidden bg-[#f8fafb] shadow-2xl sm:min-h-0 sm:max-h-[min(760px,calc(100dvh-4rem))] sm:max-w-[760px] sm:rounded-2xl sm:border sm:border-[#d8e2e9]"
      >
        <header className="border-b border-[#dce5eb] bg-white px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.18em] text-[#00539B]">IPT One · Search</p>
              <h2 id="ipt-search-title" className="mt-1 text-[22px] font-bold tracking-tight text-[#12344b] sm:text-2xl">Find what you need</h2>
              <p className="mt-1 text-sm text-[#617383]">Services, answers and places — all in one search.</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close search" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#526879] transition hover:bg-[#edf3f6] hover:text-[#00539B] focus:outline-none focus:ring-2 focus:ring-[#00539B]">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" /></svg>
            </button>
          </div>
          <label htmlFor="ipt-site-search" className="sr-only">Search IPT One services, terms and locations</label>
          <div className="mt-5 flex items-center gap-3 rounded-xl border border-[#b9cbd7] bg-white px-4 shadow-[0_2px_5px_rgba(14,50,72,.04)] transition focus-within:border-[#00539B] focus-within:ring-4 focus-within:ring-[#00539B]/10">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-[#557184]" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" strokeLinecap="round" /></svg>
            <input
              ref={inputRef}
              id="ipt-site-search"
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleInputKeyDown}
              aria-controls="ipt-search-results"
              aria-activedescendant={activeIndex >= 0 ? `ipt-search-result-${activeIndex}` : undefined}
              placeholder="Try “business fibre” or “coverage”…"
              className="h-[54px] min-w-0 flex-1 border-0 bg-transparent text-base text-[#17384f] outline-none placeholder:text-[#8999a5] focus:ring-0"
            />
            {loading && <span aria-hidden="true" className="h-4 w-4 animate-pulse rounded-full bg-[#b9d70b]" />}
          </div>
          <div className="mt-4 flex gap-2 overflow-x-auto pb-0.5" role="group" aria-label="Filter search results">
            {filters.map((item) => (
              <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => setFilter(item.value)} className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#00539B] focus:ring-offset-2 ${filter === item.value ? 'border-[#00539B] bg-[#00539B] text-white' : 'border-[#d3dfe6] bg-white text-[#476173] hover:border-[#83a9c2] hover:text-[#00539B]'}`}>
                {item.label}
              </button>
            ))}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{statusMessage}</div>
          <div className="flex items-center justify-between px-5 py-3 sm:px-7">
            <p className="text-xs font-bold uppercase tracking-[.14em] text-[#768996]">{queryValue ? `Results for “${queryValue}”` : 'Search the IPT One site'}</p>
            {currentPath && <span className="hidden text-xs text-[#8a99a4] sm:inline">Current page: {currentPath}</span>}
          </div>
          <div id="ipt-search-results" role="listbox" aria-label="Search results" className="space-y-2 px-3 pb-5 sm:px-5">
            {loading && !results.length && (
              <div aria-label="Loading search results" className="space-y-2">
                {[0, 1, 2].map((item) => <div key={item} className="h-[96px] animate-pulse rounded-xl border border-[#e0e8ed] bg-white"><div className="m-4 h-3 w-20 rounded bg-[#e8eef1]" /><div className="mx-4 h-4 w-2/3 rounded bg-[#e8eef1]" /><div className="mx-4 mt-2 h-3 w-4/5 rounded bg-[#eef2f4]" /></div>)}
              </div>
            )}
            {!loading && error && (
              <div className="rounded-xl border border-[#efd2cc] bg-[#fff8f5] p-5" role="alert">
                <p className="font-semibold text-[#793c30]">We couldn’t complete that search.</p>
                <p className="mt-1 text-sm text-[#81584e]">{error}</p>
                <button type="button" onClick={() => void search(queryValue, filter)} className="mt-4 min-h-10 rounded-lg bg-[#00539B] px-4 text-sm font-semibold text-white transition hover:bg-[#003f76] focus:outline-none focus:ring-2 focus:ring-[#00539B] focus:ring-offset-2">Try again</button>
              </div>
            )}
            {!loading && !error && hasSearched && !shownResults.length && (
              <div className="rounded-xl border border-dashed border-[#c7d6df] bg-white px-6 py-10 text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#edf4f7] text-[#00539B]">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" strokeLinecap="round" /></svg>
                </span>
                <p className="mt-3 font-semibold text-[#24445a]">No matches this time</p>
                <p className="mt-1 text-sm text-[#718391]">Try a shorter phrase or choose another category.</p>
              </div>
            )}
            {!queryValue && !loading && (
              <div className="rounded-xl border border-[#dce6eb] bg-white px-5 py-5">
                <p className="text-sm font-semibold text-[#26475d]">Search across IPT One</p>
                <p className="mt-1 text-sm leading-6 text-[#6d8190]">Look up connectivity and voice services, answers to common questions, or location information.</p>
              </div>
            )}
            {queryValue.length === 1 && !loading && (
              <p className="rounded-xl border border-[#dce6eb] bg-white px-5 py-5 text-sm text-[#6d8190]">Enter at least two characters to search.</p>
            )}
            {!loading && !error && shownResults.map((result, index) => (
              <a
                key={`${result.type}-${result.id}`}
                id={`ipt-search-result-${index}`}
                role="option"
                aria-selected={activeIndex === index}
                href={result.url}
                onMouseEnter={() => setActiveIndex(index)}
                className={`group block rounded-xl border bg-white px-4 py-4 transition-colors sm:px-5 ${activeIndex === index ? 'border-[#77a6c4] bg-[#f2f8fb] shadow-[0_3px_12px_rgba(0,83,155,.08)]' : 'border-[#dfe7ec] hover:border-[#9bbbd0] hover:bg-[#fbfdfe]'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#eaf2f7] px-2 py-1 text-[10px] font-bold uppercase tracking-[.1em] text-[#00539B]">{typeLabels[result.type]}</span>
                      {result.category && <span className="text-xs font-medium text-[#788b98]">{result.category}</span>}
                    </div>
                    <h3 className="mt-2 text-base font-bold leading-snug text-[#17384f] group-hover:text-[#00539B]">{result.title}</h3>
                    <p className="mt-1 line-clamp-2 text-sm leading-5 text-[#637988]">{result.description}</p>
                  </div>
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-1 h-5 w-5 shrink-0 text-[#90a3af] transition-transform group-hover:translate-x-0.5 group-hover:text-[#00539B]" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 12h13m-5-5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </div>
              </a>
            ))}
          </div>
        </div>
        <footer className="flex items-center justify-between border-t border-[#dce5eb] bg-white px-5 py-3 text-xs text-[#7b8c97] sm:px-7">
          <span>IPT One Telecoms · South Africa</span>
          <span className="hidden sm:inline">Use ↑ ↓ to move · Enter to open · Esc to close</span>
        </footer>
      </section>
    </div>,
    document.body,
    )
  );
};

export default SiteSearchDialog;
