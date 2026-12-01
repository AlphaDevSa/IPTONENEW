import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageSeoMetadataManager from './PageSeoMetadataManager';

export interface KeywordCluster {
  id: number;
  term: string;
  topic: string;
  intent: 'informational' | 'commercial' | 'transactional' | 'navigational';
  destinationPath: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DestinationOption {
  path: string;
  title: string;
}

type Intent = KeywordCluster['intent'];
type KeywordForm = Pick<KeywordCluster, 'term' | 'topic' | 'intent' | 'destinationPath' | 'notes'>;
type FieldErrors = Partial<Record<keyof KeywordForm, string>>;

const intents: Intent[] = ['informational', 'commercial', 'transactional', 'navigational'];
const blankForm: KeywordForm = { term: '', topic: '', intent: 'informational', destinationPath: '', notes: '' };
const inputClass = 'mt-1.5 block min-h-11 w-full rounded-lg border border-[#cbd9e1] bg-white px-3.5 py-2.5 text-sm text-[#193b52] outline-none transition placeholder:text-[#91a0a9] focus:border-[#00539B] focus:ring-4 focus:ring-[#00539B]/10';

async function keywordRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: 'same-origin',
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload as T;
}

const KeywordExplorerPanel: React.FC = () => {
  const [destinations, setDestinations] = useState<DestinationOption[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [destinationsLoading, setDestinationsLoading] = useState(true);
  const [destinationsError, setDestinationsError] = useState('');
  const [records, setRecords] = useState<KeywordCluster[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [search, setSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState('');
  const [intentFilter, setIntentFilter] = useState('');
  const [destinationFilter, setDestinationFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<KeywordCluster | null>(null);
  const [form, setForm] = useState<KeywordForm>(blankForm);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pageMetadataOpen, setPageMetadataOpen] = useState(false);
  const requestId = useRef(0);
  const termInputRef = useRef<HTMLInputElement>(null);
  const stableDestinations = useMemo(() => destinations, [destinations]);

  const loadDestinations = useCallback(async () => {
    setDestinationsLoading(true);
    setDestinationsError('');
    try {
      const payload = await keywordRequest<{ destinations: DestinationOption[]; topics: string[] }>('/api/admin/keyword-clusters/destinations');
      setDestinations(Array.isArray(payload.destinations) ? payload.destinations : []);
      setTopics(Array.isArray(payload.topics) ? payload.topics : []);
    } catch (err) {
      setDestinationsError(err instanceof Error ? err.message : 'Unable to load destination pages.');
    } finally {
      setDestinationsLoading(false);
    }
  }, []);

  const loadRecords = useCallback(async (filters: { q: string; topic: string; intent: string; destinationPath: string }) => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setLoadError('');
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.topic) params.set('topic', filters.topic);
    if (filters.intent) params.set('intent', filters.intent);
    if (filters.destinationPath) params.set('destinationPath', filters.destinationPath);
    try {
      const payload = await keywordRequest<{ records: KeywordCluster[] }>(`/api/admin/keyword-clusters?${params.toString()}`);
      if (requestId.current === currentRequest) setRecords(Array.isArray(payload.records) ? payload.records : []);
    } catch (err) {
      if (requestId.current === currentRequest) setLoadError(err instanceof Error ? err.message : 'Unable to load keyword records.');
    } finally {
      if (requestId.current === currentRequest) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDestinations();
  }, [loadDestinations]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadRecords({ q: search.trim(), topic: topicFilter, intent: intentFilter, destinationPath: destinationFilter });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [destinationFilter, intentFilter, loadRecords, search, topicFilter]);

  useEffect(() => {
    if (formOpen) window.setTimeout(() => termInputRef.current?.focus(), 30);
  }, [formOpen]);

  const openCreate = () => {
    setEditing(null);
    setForm(blankForm);
    setFieldErrors({});
    setActionError('');
    setFormOpen(true);
  };

  const openEdit = (record: KeywordCluster) => {
    setEditing(record);
    setForm({
      term: record.term,
      topic: record.topic,
      intent: record.intent,
      destinationPath: record.destinationPath,
      notes: record.notes || '',
    });
    setFieldErrors({});
    setActionError('');
    setFormOpen(true);
  };

  const validate = (): boolean => {
    const errors: FieldErrors = {};
    if (!form.term.trim()) errors.term = 'Enter a keyword or search phrase.';
    if (!form.topic.trim()) errors.topic = 'Enter a topic to group this phrase.';
    if (!form.destinationPath) errors.destinationPath = 'Choose the page this phrase should point to.';
    else if (!stableDestinations.some((item) => item.path === form.destinationPath)) errors.destinationPath = 'Choose a current destination page.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const saveRecord = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('');
    setActionError('');
    if (!validate()) return;
    setSaving(true);
    try {
      const path = editing ? `/api/admin/keyword-clusters/${editing.id}` : '/api/admin/keyword-clusters';
      const payload = await keywordRequest<{ record: KeywordCluster }>(path, {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          term: form.term.trim(),
          topic: form.topic.trim(),
          intent: form.intent,
          destinationPath: form.destinationPath,
          notes: form.notes.trim(),
        }),
      });
      setFormOpen(false);
      setNotice(editing ? 'Keyword record updated.' : 'Keyword record created.');
      setRecords((current) => {
        const next = editing ? current.map((item) => item.id === payload.record.id ? payload.record : item) : [payload.record, ...current];
        return next;
      });
      void loadRecords({ q: search.trim(), topic: topicFilter, intent: intentFilter, destinationPath: destinationFilter });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save the keyword record.');
    } finally {
      setSaving(false);
    }
  };

  const deleteRecord = async (record: KeywordCluster) => {
    const accepted = window.confirm(`Delete “${record.term}”? This cannot be undone.`);
    if (!accepted) return;
    setDeletingId(record.id);
    setActionError('');
    setNotice('');
    try {
      await keywordRequest<{ deleted: true }>(`/api/admin/keyword-clusters/${record.id}`, { method: 'DELETE' });
      setRecords((current) => current.filter((item) => item.id !== record.id));
      setNotice(`“${record.term}” was deleted.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete this keyword record.');
    } finally {
      setDeletingId(null);
    }
  };

  const topicOptions = useMemo(() => [...new Set([...topics, ...records.map((record) => record.topic)].filter(Boolean))].sort((a, b) => a.localeCompare(b)), [records, topics]);
  const destinationTitles = useMemo(() => new Map(stableDestinations.map((item) => [item.path, item.title])), [stableDestinations]);
  const formatDate = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
  };

  if (pageMetadataOpen) {
    return <PageSeoMetadataManager onBack={() => setPageMetadataOpen(false)} />;
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-[#d8e2e8] bg-[#f7f9fa] shadow-[0_8px_28px_rgba(27,58,76,.06)]">
      <header className="relative overflow-hidden border-b border-[#d7e1e7] bg-white px-5 py-6 sm:px-7">
        <div className="absolute bottom-0 left-0 top-0 w-1.5 bg-[#B9D70B]" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.17em] text-[#00539B]">IPT One · Site management</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#143750]">Keyword explorer</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#657b89]">Keep the phrases visitors use connected to the right live page.</p>
          </div>
          <div className="flex flex-wrap gap-2 self-start sm:self-auto">
            <button type="button" onClick={() => setPageMetadataOpen(true)} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#c7d8e2] bg-white px-4 text-sm font-bold text-[#00539B] shadow-sm transition hover:bg-[#f2f7fa] focus:outline-none focus:ring-4 focus:ring-[#00539B]/15">
              Page SEO &amp; Metadata
            </button>
            <button type="button" onClick={openCreate} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#00539B] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#003f76] focus:outline-none focus:ring-4 focus:ring-[#00539B]/20">
              <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 3v14M3 10h14" strokeLinecap="round" /></svg>
              Add keyword
            </button>
          </div>
        </div>
      </header>

      <div className="p-4 sm:p-6">
        {notice && <div role="status" className="mb-4 flex items-start gap-2 rounded-lg border border-[#dce8ae] bg-[#f5f9e6] px-4 py-3 text-sm text-[#526215]"><span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-[#91ad00]" />{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss success message" className="ml-auto text-[#61721a] hover:text-[#2e3a00]">×</button></div>}
        {actionError && <div role="alert" className="mb-4 rounded-lg border border-[#efd2cc] bg-[#fff8f5] px-4 py-3 text-sm text-[#793c30]">{actionError}</div>}
        {destinationsError && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#efd2cc] bg-[#fff8f5] px-4 py-3 text-sm text-[#793c30]"><span>Destination pages unavailable: {destinationsError}</span><button type="button" onClick={() => void loadDestinations()} className="rounded-md px-3 py-2 font-bold text-[#00539B] hover:bg-white">Retry</button></div>}

        <div className="grid gap-3 rounded-xl border border-[#dce5ea] bg-white p-3 sm:grid-cols-2 xl:grid-cols-[minmax(200px,1.7fr)_repeat(3,minmax(150px,1fr))] sm:p-4">
          <label className="text-xs font-bold uppercase tracking-[.08em] text-[#6a7e8b] sm:col-span-2 xl:col-span-1">
            Search records
            <span className="relative mt-1.5 block">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8295a1]" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" strokeLinecap="round" /></svg>
              <input aria-label="Search keyword records" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Keyword, topic or notes" className={`${inputClass} mt-0 pl-9`} />
            </span>
          </label>
          <label className="text-xs font-bold uppercase tracking-[.08em] text-[#6a7e8b]">
            Topic
            <select value={topicFilter} onChange={(event) => setTopicFilter(event.target.value)} className={inputClass}>
              <option value="">All topics</option>
              {topicOptions.map((topic) => <option key={topic} value={topic}>{topic}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold uppercase tracking-[.08em] text-[#6a7e8b]">
            Intent
            <select value={intentFilter} onChange={(event) => setIntentFilter(event.target.value)} className={inputClass}>
              <option value="">All intents</option>
              {intents.map((intent) => <option key={intent} value={intent}>{intent[0].toUpperCase() + intent.slice(1)}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold uppercase tracking-[.08em] text-[#6a7e8b]">
            Destination
            <select value={destinationFilter} onChange={(event) => setDestinationFilter(event.target.value)} className={inputClass}>
              <option value="">{destinationsLoading ? 'Loading destinations…' : 'All destinations'}</option>
              {stableDestinations.map((destination) => <option key={destination.path} value={destination.path}>{destination.title}</option>)}
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-[#617583]">{loading ? 'Loading keyword records…' : `${records.length} ${records.length === 1 ? 'record' : 'records'}`}</p>
          <button type="button" onClick={() => void loadRecords({ q: search.trim(), topic: topicFilter, intent: intentFilter, destinationPath: destinationFilter })} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#00539B] transition hover:bg-[#eaf2f7] disabled:cursor-wait disabled:opacity-60">
            <svg aria-hidden="true" viewBox="0 0 20 20" className={`h-4 w-4 ${loading ? 'animate-pulse' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M16.5 9a6.5 6.5 0 0 0-11.8-3L3 8m0 0V4m0 4h4M3.5 11a6.5 6.5 0 0 0 11.8 3L17 12m0 0v4m0-4h-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            Refresh
          </button>
        </div>

        {loadError && <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#efd2cc] bg-[#fff8f5] p-4 text-sm text-[#793c30]"><span>{loadError}</span><button type="button" onClick={() => void loadRecords({ q: search.trim(), topic: topicFilter, intent: intentFilter, destinationPath: destinationFilter })} className="rounded-md px-3 py-2 font-bold text-[#00539B] hover:bg-white">Retry</button></div>}

        <div className="mt-4 overflow-hidden rounded-xl border border-[#dce5ea] bg-white">
          {loading && !records.length ? (
            <div aria-label="Loading keyword records" className="space-y-3 p-4 sm:p-5">
              {[0, 1, 2].map((index) => <div key={index} className="animate-pulse border-b border-[#edf1f3] pb-4 last:border-0"><div className="h-4 w-1/3 rounded bg-[#e8eef1]" /><div className="mt-3 h-3 w-2/3 rounded bg-[#eef2f4]" /></div>)}
            </div>
          ) : loadError && !records.length ? (
            <div className="px-5 py-12 text-center"><p className="font-semibold text-[#345469]">Keyword records couldn’t be loaded</p><p className="mt-1 text-sm text-[#788c99]">Check your connection and try again.</p></div>
          ) : !records.length ? (
            <div className="px-5 py-12 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#edf4f7] text-[#00539B]"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 5.5h16M4 10h16M4 14.5h10M4 19h7" strokeLinecap="round" /></svg></span>
              <p className="mt-3 font-bold text-[#294a5f]">{search || topicFilter || intentFilter || destinationFilter ? 'No records match these filters' : 'No keyword records yet'}</p>
              <p className="mt-1 text-sm text-[#718491]">{search || topicFilter || intentFilter || destinationFilter ? 'Adjust your filters or clear the search.' : 'Add a phrase to connect it with a current IPT One page.'}</p>
              {!search && !topicFilter && !intentFilter && !destinationFilter && <button type="button" onClick={openCreate} className="mt-4 rounded-lg bg-[#00539B] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#003f76]">Add first keyword</button>}
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[860px] table-fixed text-left text-sm">
                  <thead className="border-b border-[#e5ebef] bg-[#f7f9fa] text-[11px] uppercase tracking-[.1em] text-[#748895]">
                    <tr><th className="w-[24%] px-4 py-3 font-bold">Keyword / phrase</th><th className="w-[14%] px-4 py-3 font-bold">Topic</th><th className="w-[14%] px-4 py-3 font-bold">Intent</th><th className="w-[24%] px-4 py-3 font-bold">Destination</th><th className="w-[12%] px-4 py-3 font-bold">Updated</th><th className="w-[12%] px-4 py-3 font-bold">Actions</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1f3]">
                    {records.map((record) => <tr key={record.id} className="align-top transition-colors hover:bg-[#fbfcfd]">
                      <td className="px-4 py-4"><p className="font-bold text-[#1c3e54]">{record.term}</p>{record.notes && <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#71838f]">{record.notes}</p>}</td>
                      <td className="px-4 py-4 text-[#536b7a]">{record.topic}</td>
                      <td className="px-4 py-4"><span className="inline-flex rounded-full bg-[#edf4f7] px-2.5 py-1 text-xs font-semibold capitalize text-[#385b70]">{record.intent}</span></td>
                      <td className="px-4 py-4"><p className="truncate font-semibold text-[#31566e]" title={destinationTitles.get(record.destinationPath) || record.destinationPath}>{destinationTitles.get(record.destinationPath) || record.destinationPath}</p><p className="mt-1 truncate font-mono text-[11px] text-[#8796a0]">{record.destinationPath}</p></td>
                      <td className="px-4 py-4 text-xs text-[#758894]">{formatDate(record.updatedAt)}</td>
                      <td className="px-4 py-4"><div className="flex items-center gap-1"><button type="button" aria-label={`Edit keyword ${record.term}`} onClick={() => openEdit(record)} className="min-h-9 rounded-md px-2.5 text-xs font-bold text-[#00539B] transition hover:bg-[#eaf2f7]">Edit</button><button type="button" aria-label={`Delete keyword ${record.term}`} disabled={deletingId === record.id} onClick={() => void deleteRecord(record)} className="min-h-9 rounded-md px-2.5 text-xs font-bold text-[#9a4b3f] transition hover:bg-[#fff1ed] disabled:opacity-50">{deletingId === record.id ? 'Deleting…' : 'Delete'}</button></div></td>
                    </tr>)}
                  </tbody>
                </table>
              </div>
              <div className="divide-y divide-[#e9eef1] md:hidden">
                {records.map((record) => <article key={record.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><h3 className="break-words font-bold text-[#1c3e54]">{record.term}</h3><p className="mt-1 text-xs text-[#718491]">{record.topic} <span className="px-1 text-[#b3bec5]">/</span> <span className="capitalize">{record.intent}</span></p></div>
                    <span className="shrink-0 rounded-full bg-[#edf4f7] px-2.5 py-1 text-[11px] font-semibold text-[#385b70]">{formatDate(record.updatedAt)}</span>
                  </div>
                  <div className="mt-3 rounded-lg bg-[#f6f8f9] px-3 py-2.5"><p className="text-xs font-semibold text-[#3f6175]">{destinationTitles.get(record.destinationPath) || record.destinationPath}</p><p className="mt-0.5 break-all font-mono text-[10px] text-[#8796a0]">{record.destinationPath}</p></div>
                  {record.notes && <p className="mt-2 text-sm leading-5 text-[#6d818e]">{record.notes}</p>}
                   <div className="mt-3 flex gap-2"><button type="button" aria-label={`Edit keyword ${record.term}`} onClick={() => openEdit(record)} className="min-h-10 rounded-lg border border-[#bfd0db] px-4 text-sm font-bold text-[#00539B] hover:bg-[#f1f7fa]">Edit</button><button type="button" aria-label={`Delete keyword ${record.term}`} disabled={deletingId === record.id} onClick={() => void deleteRecord(record)} className="min-h-10 rounded-lg px-4 text-sm font-bold text-[#9a4b3f] hover:bg-[#fff1ed] disabled:opacity-50">{deletingId === record.id ? 'Deleting…' : 'Delete'}</button></div>
                </article>)}
              </div>
            </>
          )}
        </div>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[#09263d]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setFormOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="keyword-form-title" className="max-h-[94dvh] w-full overflow-y-auto rounded-t-2xl border border-[#d8e2e8] bg-[#f8fafb] shadow-2xl sm:max-w-[620px] sm:rounded-2xl">
            <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#dce5eb] bg-white px-5 py-5 sm:px-6">
              <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#00539B]">Keyword records</p><h2 id="keyword-form-title" className="mt-1 text-xl font-extrabold text-[#143750]">{editing ? 'Edit keyword' : 'Add a keyword'}</h2><p className="mt-1 text-sm text-[#71838f]">Choose the live page that best answers this search.</p></div>
              <button type="button" disabled={saving} onClick={() => setFormOpen(false)} aria-label="Close keyword form" className="flex h-10 w-10 items-center justify-center rounded-lg text-[#667d8b] hover:bg-[#edf3f6] disabled:opacity-50"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" /></svg></button>
            </header>
            <form onSubmit={saveRecord} noValidate className="space-y-4 px-5 py-5 sm:px-6 sm:py-6">
              {actionError && <div role="alert" className="rounded-lg border border-[#efd2cc] bg-[#fff8f5] px-4 py-3 text-sm text-[#793c30]">{actionError}</div>}
              <label className="block text-sm font-bold text-[#365366]">Keyword or phrase <span className="text-[#b45646]">*</span>
                <input ref={termInputRef} value={form.term} maxLength={200} onChange={(event) => { setForm((value) => ({ ...value, term: event.target.value })); setFieldErrors((value) => ({ ...value, term: undefined })); }} aria-invalid={Boolean(fieldErrors.term)} aria-describedby={fieldErrors.term ? 'keyword-term-error' : undefined} placeholder="e.g. business fibre coverage" className={`${inputClass} ${fieldErrors.term ? 'border-[#bd5e50] focus:border-[#bd5e50] focus:ring-[#bd5e50]/10' : ''}`} />
                {fieldErrors.term && <span id="keyword-term-error" className="mt-1 block text-xs font-medium text-[#a04437]">{fieldErrors.term}</span>}
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-bold text-[#365366]">Topic <span className="text-[#b45646]">*</span>
                  <input value={form.topic} maxLength={100} onChange={(event) => { setForm((value) => ({ ...value, topic: event.target.value })); setFieldErrors((value) => ({ ...value, topic: undefined })); }} aria-invalid={Boolean(fieldErrors.topic)} aria-describedby={fieldErrors.topic ? 'keyword-topic-error' : undefined} placeholder="e.g. Connectivity" className={`${inputClass} ${fieldErrors.topic ? 'border-[#bd5e50]' : ''}`} />
                  {fieldErrors.topic && <span id="keyword-topic-error" className="mt-1 block text-xs font-medium text-[#a04437]">{fieldErrors.topic}</span>}
                </label>
                <label className="block text-sm font-bold text-[#365366]">Search intent <span className="text-[#b45646]">*</span>
                  <select value={form.intent} onChange={(event) => setForm((value) => ({ ...value, intent: event.target.value as Intent }))} className={inputClass}>
                    {intents.map((intent) => <option key={intent} value={intent}>{intent[0].toUpperCase() + intent.slice(1)}</option>)}
                  </select>
                </label>
              </div>
              <label className="block text-sm font-bold text-[#365366]">Destination page <span className="text-[#b45646]">*</span>
                <select value={form.destinationPath} onChange={(event) => { setForm((value) => ({ ...value, destinationPath: event.target.value })); setFieldErrors((value) => ({ ...value, destinationPath: undefined })); }} aria-invalid={Boolean(fieldErrors.destinationPath)} aria-describedby={fieldErrors.destinationPath ? 'keyword-destination-error' : undefined} className={`${inputClass} ${fieldErrors.destinationPath ? 'border-[#bd5e50]' : ''}`}>
                  <option value="">{destinationsLoading ? 'Loading live pages…' : 'Choose a live page'}</option>
                  {stableDestinations.map((destination) => <option key={destination.path} value={destination.path}>{destination.title} — {destination.path}</option>)}
                </select>
                {fieldErrors.destinationPath && <span id="keyword-destination-error" className="mt-1 block text-xs font-medium text-[#a04437]">{fieldErrors.destinationPath}</span>}
                {!destinationsLoading && !stableDestinations.length && <span className="mt-1 block text-xs text-[#a35f25]">No destination pages are available. Retry loading the current page list before creating records.</span>}
              </label>
              <label className="block text-sm font-bold text-[#365366]">Notes <span className="font-normal text-[#81919b]">(optional)</span>
                <textarea value={form.notes} maxLength={2000} rows={3} onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))} placeholder="Context for editors, such as wording to preserve." className={`${inputClass} min-h-[92px] resize-y`} />
              </label>
              <div className="flex flex-col-reverse gap-2 border-t border-[#e0e7eb] pt-4 sm:flex-row sm:justify-end">
                <button type="button" disabled={saving} onClick={() => setFormOpen(false)} className="min-h-11 rounded-lg border border-[#cad8e0] bg-white px-5 text-sm font-bold text-[#536b79] transition hover:bg-[#f6f8f9] disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={saving || !stableDestinations.length} className="min-h-11 rounded-lg bg-[#00539B] px-5 text-sm font-bold text-white shadow-sm transition hover:bg-[#003f76] focus:outline-none focus:ring-4 focus:ring-[#00539B]/20 disabled:cursor-not-allowed disabled:opacity-55">{saving ? 'Saving…' : editing ? 'Save changes' : 'Create keyword'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
};

export default KeywordExplorerPanel;
