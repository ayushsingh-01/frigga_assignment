import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowUpRight, ChartNoAxesColumnIncreasing, ClipboardList, LayoutDashboard, LogOut, Plus, Search } from 'lucide-react';
import { api } from './api.js';
import { Analytics, Brand, Detail, Dialog, IncidentForm, Register, Select, choices } from './ui.jsx';

const sessionKey = 'incidenthub.session';
const views = [
  ['Overview', LayoutDashboard, 'Monitor incident activity and prioritize ongoing work.'],
  ['Incidents', ClipboardList, 'Find incidents and follow their progress.'],
  ['Analytics', ChartNoAxesColumnIncreasing, 'Track severity, status, and time to resolution.'],
];
const defaults = { search: '', severity: '', status: '', category: '', page: 1 };

function readSession() {
  try { return JSON.parse(sessionStorage.getItem(sessionKey)); } catch { return null; }
}

export function App() {
  const [session, setSession] = useState(readSession);
  const updateSession = useCallback(value => {
    if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
    else sessionStorage.removeItem(sessionKey);
    setSession(value);
  }, []);
  return session ? <Workspace session={session} updateSession={updateSession} /> : <Auth onSession={updateSession} />;
}

function ErrorMessage({ message }) {
  return message && <p className="error" role="alert">{message}</p>;
}

function Auth({ onSession }) {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSession(await api(register ? '/auth/register' : '/auth/login', {
        method: 'POST', body: Object.fromEntries(new FormData(event.currentTarget)),
      }));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <main className="auth-page">
    <section className="auth-intro"><Brand /><div><Activity size={64} strokeWidth={1.25} />
      <h1>Know what’s down.<br />Track what’s next.</h1>
      <p>Report incidents, track investigations, and record how issues were resolved.</p></div></section>
    <section className="auth-content"><form className="stack auth-form" onSubmit={submit}>
      <h2>{register ? 'Create an account' : 'Sign in'}</h2><ErrorMessage message={error} />
      {register && <label>Name<input name="name" autoComplete="name" minLength={2} maxLength={80} required /></label>}
      <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
      <label>Password<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : undefined} maxLength={72} required /></label>
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="text-button" disabled={busy} onClick={() => { setRegister(!register); setError(''); }}>
        {register ? 'Already registered? Sign in' : 'New to IncidentHub? Create an account'}</button>
    </form></section>
  </main>;
}

function Workspace({ session, updateSession }) {
  const [view, setView] = useState('Overview');
  const [filters, setFilters] = useState(defaults);
  const [stats, setStats] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [statsError, setStatsError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [item, setItem] = useState(null);
  const [dialogError, setDialogError] = useState('');
  const [busy, setBusy] = useState(false);

  const request = useCallback(async (path, options) => {
    try { return await api(path, { ...options, token: session.token }); }
    catch (failure) {
      if (failure.status === 401) updateSession(null);
      throw failure;
    }
  }, [session.token, updateSession]);

  useEffect(() => {
    const controller = new AbortController();
    setStatsError('');
    request('/incidents/analytics', { signal: controller.signal }).then(setStats).catch(failure => {
      if (!controller.signal.aborted) setStatsError(failure.message);
    });
    return () => controller.abort();
  }, [request, revision]);

  useEffect(() => {
    if (view === 'Analytics') return;
    const controller = new AbortController();
    const query = new URLSearchParams(Object.entries(view === 'Overview' ? defaults : filters).filter(([, value]) => value !== ''));
    setLoading(true);
    setListError('');
    const timer = setTimeout(async () => {
      try {
        const result = await request('/incidents?' + query, { signal: controller.signal });
        if (!controller.signal.aborted) setData(result);
      } catch (failure) {
        if (!controller.signal.aborted) setListError(failure.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 160);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, request, revision, view]);

  function navigate(next) {
    if (next === view) return;
    setData(null);
    setView(next);
  }

  function show(next) {
    setDialogError('');
    setDialog(next);
  }

  async function perform(action) {
    setBusy(true);
    setDialogError('');
    try { await action(); }
    catch (failure) { setDialogError(failure.message); }
    finally { setBusy(false); }
  }

  function open(id) {
    setItem(null);
    show('detail');
    return perform(async () => setItem(await request('/incidents/' + id)));
  }

  function mutate(method, suffix, body, message, next = 'detail') {
    return perform(async () => {
      setItem((await request('/incidents' + suffix, { method, body })) ?? null);
      setNotice(message);
      show(next);
      if (method === 'DELETE' && data?.items.length === 1 && filters.page > 1) {
        setFilters(previous => ({ ...previous, page: previous.page - 1 }));
      }
      setRevision(previous => previous + 1);
    });
  }

  function changeFilter(key, value) {
    setFilters(previous => ({ ...previous, [key]: value, page: key === 'page' ? value : 1 }));
  }

  const close = () => { if (!busy) show(null); };
  const error = (view !== 'Incidents' && statsError) || (view !== 'Analytics' && listError);
  const itemPath = '/' + item?._id;
  return <div className="workspace">
    <aside className="sidebar"><Brand />
      <nav aria-label="Workspace">{views.map(([label, Icon]) => <button key={label} aria-current={label === view ? 'page' : undefined} onClick={() => navigate(label)}>
        <Icon size={19} />{label}</button>)}</nav>
      <div className="profile"><span className="avatar">{session.user.name[0].toUpperCase()}</span>
        <div><strong>{session.user.name}</strong><small>{session.user.email}</small></div>
        <button className="icon" aria-label="Sign out" onClick={() => updateSession(null)}><LogOut size={18} /></button></div>
    </aside>
    <main className="main">
      <header className="page-head"><div><h1>{view}</h1><p>{views.find(([label]) => label === view)[2]}</p></div>
        <button className="primary" onClick={() => show('new')}><Plus size={18} /> Report incident</button></header>
      <ErrorMessage message={error} />
      {error && <button className="secondary retry" onClick={() => setRevision(previous => previous + 1)}>Retry</button>}
      <div className="sr-only" role="status">{notice}</div>
      {view !== 'Incidents' && <Analytics stats={stats} />}
      {view !== 'Analytics' && <section className="panel register">
        <header><h2>{view === 'Overview' ? 'Recent incidents' : 'Incident register'}</h2>
          {view === 'Overview' && <button className="text-button" onClick={() => navigate('Incidents')}>View register <ArrowUpRight size={16} /></button>}</header>
        {view === 'Incidents' && <div className="filters">
          <label>Search<div className="search"><Search size={17} /><input value={filters.search} maxLength={120} placeholder="Search incidents…" onChange={event => changeFilter('search', event.target.value)} /></div></label>
          {[['severity', 'Severity', 'All severities'], ['status', 'Status', 'All statuses'], ['category', 'Category', 'All categories']].map(([key, label, all]) =>
            <Select key={key} label={label} values={choices[key]} value={filters[key]} all={all} onChange={event => changeFilter(key, event.target.value)} />)}
        </div>}
        <Register data={data} busy={loading} open={open} onPage={view === 'Incidents' ? page => changeFilter('page', page) : undefined} />
      </section>}
    </main>
    {dialog && <Dialog title={{ new: 'Report incident', edit: 'Edit incident', detail: item?.title ?? 'Incident details', delete: 'Delete incident?' }[dialog]} close={close}>
      <ErrorMessage message={dialogError} />
      {dialog === 'new' && <IncidentForm key="new" busy={busy} cancel={close} save={body => mutate('POST', '', body, 'Incident reported.')} />}
      {dialog === 'edit' && <IncidentForm key="edit" item={item} busy={busy} cancel={() => show('detail')} save={body => mutate('PATCH', itemPath, body, 'Incident updated.')} />}
      {dialog === 'detail' && busy && !item && <p>Loading incident…</p>}
      {dialog === 'detail' && item && <Detail item={item} busy={busy} edit={() => show('edit')} remove={() => show('delete')}
        addNote={message => mutate('POST', itemPath + '/notes', { message }, 'Progress note added.')} />}
      {dialog === 'delete' && <div className="stack"><p>This permanently deletes <strong>{item.title}</strong> and its timeline.</p>
        <div className="actions"><button className="secondary" disabled={busy} onClick={() => show('detail')}>Cancel</button>
          <button className="danger" disabled={busy} onClick={() => mutate('DELETE', itemPath, undefined, 'Incident deleted.', null)}>Delete incident</button></div></div>}
    </Dialog>}
  </div>;
}