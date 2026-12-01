import React, { useCallback, useEffect, useMemo, useState } from 'react';

interface PageKeywordRecord {
  term: string;
  topic: string;
  intent: string;
  notes: string;
}

interface SeoPage {
  path: string;
  canonical: string;
  title: string;
  description: string;
  keywords: string;
  defaultTitle: string;
  defaultDescription: string;
  defaultKeywords: string;
  indexable: boolean;
  robots: string;
  socialTitle: string;
  socialDescription: string;
  structuredData: string[];
  hasCustomMetadata: boolean;
  updatedAt: string | null;
  associatedKeywords: string[];
  keywordRecords: PageKeywordRecord[];
}

interface Props {
  onBack: () => void;
}

interface SeoForm {
  title: string;
  description: string;
  keywords: string;
}

const inputClass = 'mt-1.5 block min-h-11 w-full rounded-lg border border-[#cbd9e1] bg-white px-3.5 py-2.5 text-sm text-[#193b52] outline-none transition focus:border-[#00539B] focus:ring-4 focus:ring-[#00539B]/10';
const buttonClass = 'inline-flex min-h-10 items-center justify-center rounded-lg bg-[#00539B] px-4 text-sm font-bold text-white transition hover:bg-[#003f76] disabled:cursor-wait disabled:opacity-60';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: 'same-origin',
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload as T;
}

const PageSeoMetadataManager: React.FC<Props> = ({ onBack }) => {
  const [pages, setPages] = useState<SeoPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<SeoPage | null>(null);
  const [form, setForm] = useState<SeoForm>({ title: '', description: '', keywords: '' });
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadPages = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const payload = await request<{ pages: SeoPage[] }>('/api/admin/seo-metadata');
      setPages(Array.isArray(payload.pages) ? payload.pages : []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to load active page SEO.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPages();
  }, [loadPages]);

  const filteredPages = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('en-ZA');
    if (!query) return pages;
    return pages.filter((page) => [
      page.path,
      page.title,
      page.description,
      page.keywords,
      ...page.associatedKeywords,
      ...page.keywordRecords.map((keyword) => `${keyword.term} ${keyword.topic}`),
    ].join(' ').toLocaleLowerCase('en-ZA').includes(query));
  }, [pages, search]);

  const openEditor = (page: SeoPage) => {
    setEditing(page);
    setForm({ title: page.title, description: page.description, keywords: page.keywords });
    setActionError('');
    setNotice('');
  };

  const saveMetadata = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setActionError('');
    setNotice('');
    try {
      await request('/api/admin/seo-metadata', {
        method: 'PUT',
        body: JSON.stringify({ path: editing.path, ...form }),
      });
      setEditing(null);
      setNotice(`SEO metadata saved for ${editing.path}.`);
      await loadPages();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to save page SEO metadata.');
    } finally {
      setSaving(false);
    }
  };

  const resetMetadata = async () => {
    if (!editing) return;
    const accepted = window.confirm(`Restore the original website metadata for ${editing.path}?`);
    if (!accepted) return;
    setResetting(true);
    setActionError('');
    setNotice('');
    try {
      await request('/api/admin/seo-metadata/reset', {
        method: 'POST',
        body: JSON.stringify({ path: editing.path }),
      });
      const path = editing.path;
      setEditing(null);
      setNotice(`Website defaults restored for ${path}.`);
      await loadPages();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to restore website defaults.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[#d8e2e8] bg-[#f7f9fa] shadow-[0_8px_28px_rgba(27,58,76,.06)]">
      <header className="relative border-b border-[#d7e1e7] bg-white px-5 py-6 sm:px-7">
        <div className="absolute bottom-0 left-0 top-0 w-1.5 bg-[#B9D70B]" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.17em] text-[#00539B]">IPT One · Site management</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#143750]">Page SEO and metadata</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-[#657b89]">Review the metadata currently active on every public destination. Saved edits update the page title, description, keywords, search previews and structured data.</p>
          </div>
          <button type="button" onClick={onBack} className="min-h-10 self-start rounded-lg border border-[#cad8e0] bg-white px-3.5 text-sm font-bold text-[#31566e] hover:bg-[#f1f6f8]">Back to Keyword Explorer</button>
        </div>
      </header>

      <div className="space-y-4 p-4 sm:p-6">
        {notice && <p role="status" className="rounded-lg border border-[#dce8ae] bg-[#f5f9e6] px-4 py-3 text-sm text-[#526215]">{notice}</p>}
        {actionError && <p role="alert" className="rounded-lg border border-[#efd2cc] bg-[#fff8f5] px-4 py-3 text-sm text-[#793c30]">{actionError}</p>}
        {loadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#efd2cc] bg-[#fff8f5] px-4 py-3 text-sm text-[#793c30]"><span>{loadError}</span><button type="button" onClick={() => void loadPages()} className="rounded-md px-3 py-2 font-bold text-[#00539B] hover:bg-white">Retry</button></div>}

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className="text-xs font-bold uppercase tracking-[.08em] text-[#6a7e8b]">
            Search pages and associated keywords
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Page name, URL, keyword or phrase" className={inputClass} />
          </label>
          <button type="button" onClick={() => void loadPages()} disabled={loading} className="self-end rounded-lg px-4 py-3 text-sm font-bold text-[#00539B] hover:bg-white disabled:opacity-50">Refresh SEO</button>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-white px-3 py-1.5 font-semibold text-[#456274]">{pages.length} public destinations</span>
          <span className="rounded-full bg-white px-3 py-1.5 font-semibold text-[#456274]">{pages.filter((page) => page.hasCustomMetadata).length} custom metadata edits</span>
          <span className="rounded-full bg-white px-3 py-1.5 font-semibold text-[#456274]">Defaults are shown when no custom edit exists</span>
        </div>

        <div className="overflow-hidden rounded-xl border border-[#dce5ea] bg-white">
          {loading && !pages.length ? (
            <div role="status" className="p-6 text-sm text-[#718491]">Loading active SEO for every page…</div>
          ) : loadError && !pages.length ? (
            <div className="p-8 text-center text-sm text-[#718491]">Page SEO details could not be loaded.</div>
          ) : !filteredPages.length ? (
            <div className="p-8 text-center text-sm text-[#718491]">{search ? 'No destinations match this search.' : 'No public destinations are available.'}</div>
          ) : (
            <div className="divide-y divide-[#e9eef1]">
              {filteredPages.map((page) => (
                <article key={page.path} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="break-words font-bold text-[#1c3e54]">{page.title}</h3>
                        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${page.indexable ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{page.indexable ? 'SEO active · indexable' : 'Noindex'}</span>
                        {page.hasCustomMetadata && <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800">Custom metadata</span>}
                      </div>
                      <p className="mt-1 break-all font-mono text-xs text-[#80919c]">{page.path}</p>
                      <p className="mt-2 max-w-5xl text-sm leading-5 text-[#617583]">{page.description}</p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {page.associatedKeywords.map((keyword) => <span key={keyword} className="rounded-full border border-[#dce6eb] bg-[#f7fafb] px-2.5 py-1 text-xs text-[#36586d]">{keyword}</span>)}
                      </div>
                      <details className="mt-3">
                        <summary className="w-fit cursor-pointer text-xs font-bold text-[#00539B]">View active SEO signals and explorer keywords</summary>
                        <div className="mt-3 grid gap-3 rounded-lg bg-[#f7f9fa] p-3 text-xs sm:grid-cols-2">
                          <div><span className="font-bold text-[#617583]">Canonical</span><p className="mt-1 break-all font-mono text-[#36586d]">{page.canonical}</p></div>
                          <div><span className="font-bold text-[#617583]">Robots</span><p className="mt-1 text-[#36586d]">{page.robots}</p></div>
                          <div><span className="font-bold text-[#617583]">Open Graph / social title</span><p className="mt-1 text-[#36586d]">{page.socialTitle}</p></div>
                          <div><span className="font-bold text-[#617583]">Social description</span><p className="mt-1 text-[#36586d]">{page.socialDescription}</p></div>
                          <div className="sm:col-span-2"><span className="font-bold text-[#617583]">Structured data</span><p className="mt-1 text-[#36586d]">{page.structuredData.join(' · ')}</p></div>
                          <div className="sm:col-span-2"><span className="font-bold text-[#617583]">Keyword Explorer records</span>
                            {page.keywordRecords.length
                              ? <ul className="mt-1 flex flex-wrap gap-1.5">{page.keywordRecords.map((keyword) => <li key={`${keyword.topic}-${keyword.term}`} className="rounded-full bg-white px-2.5 py-1 text-[#36586d]">{keyword.term} <span className="text-[#8596a0]">· {keyword.topic} · {keyword.intent}</span></li>)}</ul>
                              : <p className="mt-1 text-[#84949e]">No additional Keyword Explorer records are assigned.</p>}
                          </div>
                        </div>
                      </details>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <a href={page.path} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-[#cad8e0] px-3.5 text-sm font-bold text-[#31566e] hover:bg-[#f1f6f8]">Open page</a>
                      <button type="button" onClick={() => openEditor(page)} className={buttonClass}>Edit metadata</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[130] flex items-end justify-center bg-[#09263d]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving && !resetting) setEditing(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="page-seo-editor-title" className="max-h-[94dvh] w-full overflow-y-auto rounded-t-2xl border border-[#d8e2e8] bg-[#f8fafb] shadow-2xl sm:max-w-2xl sm:rounded-2xl">
            <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#dce5eb] bg-white px-5 py-5 sm:px-6">
              <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#00539B]">Page metadata</p><h2 id="page-seo-editor-title" className="mt-1 text-xl font-extrabold text-[#143750]">Edit SEO metadata</h2><p className="mt-1 break-all font-mono text-xs text-[#71838f]">{editing.path}</p></div>
              <button type="button" disabled={saving || resetting} onClick={() => setEditing(null)} aria-label="Close metadata editor" className="flex h-10 w-10 items-center justify-center rounded-lg text-[#667d8b] hover:bg-[#edf3f6] disabled:opacity-50">×</button>
            </header>
            <form onSubmit={saveMetadata} className="space-y-4 px-5 py-5 sm:px-6 sm:py-6">
              {actionError && <p role="alert" className="rounded-lg border border-[#efd2cc] bg-[#fff8f5] px-4 py-3 text-sm text-[#793c30]">{actionError}</p>}
              <div className="rounded-lg border border-[#dce5ea] bg-white p-3 text-xs leading-5 text-[#657b89]">
                <p><strong>Current canonical:</strong> <span className="break-all font-mono">{editing.canonical}</span></p>
                <p><strong>Index status:</strong> {editing.robots} · {editing.structuredData.join(', ')}</p>
                <p><strong>Social preview:</strong> uses the saved title and description below.</p>
              </div>
              <label className="block text-sm font-bold text-[#365366]">Page title
                <input required maxLength={160} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} className={inputClass} />
                <span className="mt-1 block text-xs font-normal text-[#81919b]">{form.title.length}/160 characters</span>
              </label>
              <label className="block text-sm font-bold text-[#365366]">Meta description
                <textarea required maxLength={500} rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} className={`${inputClass} min-h-[96px] resize-y`} />
                <span className="mt-1 block text-xs font-normal text-[#81919b]">{form.description.length}/500 characters</span>
              </label>
              <label className="block text-sm font-bold text-[#365366]">Keywords associated with this page
                <textarea required maxLength={3000} rows={5} value={form.keywords} onChange={(event) => setForm((current) => ({ ...current, keywords: event.target.value }))} className={`${inputClass} min-h-[130px] resize-y`} />
                <span className="mt-1 block text-xs font-normal text-[#81919b]">Separate phrases with commas. This also updates the keywords shown above.</span>
              </label>
              <div className="flex flex-col-reverse gap-2 border-t border-[#e0e7eb] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <button type="button" disabled={saving || resetting || !editing.hasCustomMetadata} onClick={() => void resetMetadata()} className="min-h-10 rounded-lg px-3 text-sm font-bold text-[#995042] hover:bg-[#fff1ed] disabled:cursor-not-allowed disabled:opacity-45">{resetting ? 'Restoring…' : 'Restore website defaults'}</button>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <button type="button" disabled={saving || resetting} onClick={() => setEditing(null)} className="min-h-10 rounded-lg border border-[#cad8e0] bg-white px-4 text-sm font-bold text-[#536b79] hover:bg-[#f6f8f9]">Cancel</button>
                  <button type="submit" disabled={saving || resetting || !form.title.trim() || !form.description.trim() || !form.keywords.trim()} className={buttonClass}>{saving ? 'Saving…' : 'Save metadata'}</button>
                </div>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
};

export default PageSeoMetadataManager;
