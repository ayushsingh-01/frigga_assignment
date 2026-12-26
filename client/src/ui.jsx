import { useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Layers3, Radio, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export const choices = {
  severity: ['Critical', 'High', 'Medium', 'Low'],
  status: ['Open', 'Investigating', 'Resolved'],
  category: ['Infrastructure', 'Database', 'API', 'Deployment', 'Security', 'Other'],
};
export const date = value => new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(new Date(value));

export function Brand() {
  return <div className="brand"><span><Activity size={23} /></span>IncidentHub</div>;
}

export function Badge({ value }) {
  return <span className={'badge ' + value.toLowerCase()}>{value}</span>;
}

export function Select({ label, values, all, ...props }) {
  return <label>{label}<select {...props}>{all && <option value="">{all}</option>}
    {values.map(value => <option key={value}>{value}</option>)}</select></label>;
}

export function Dialog({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); close(); }}>
    <header><h2 id="dialog-title">{title}</h2><button className="icon" aria-label="Close dialog" onClick={close}><X size={21} /></button></header>
    <div className="dialog-body">{children}</div>
  </dialog>;
}

export function IncidentForm({ item, save, cancel, busy }) {
  const [status, setStatus] = useState(item?.status ?? 'Open');
  return <form className="stack" onSubmit={event => {
    event.preventDefault();
    save(Object.fromEntries(new FormData(event.currentTarget)));
  }}>
    <label>Title<input name="title" defaultValue={item?.title} required minLength={3} maxLength={120} /></label>
    <label>Description<textarea name="description" defaultValue={item?.description} required minLength={5} maxLength={4000} rows={4} /></label>
    <div className="form-grid">
      <Select label="Category" name="category" values={choices.category} defaultValue={item?.category} />
      <Select label="Severity" name="severity" values={choices.severity} defaultValue={item?.severity ?? 'Medium'} />
    </div>
    {item && <Select label="Status" name="status" values={choices.status} value={status} onChange={event => setStatus(event.target.value)} />}
    {status === 'Resolved' && <label>Resolution notes<textarea name="resolutionNotes" defaultValue={item?.resolutionNotes} required maxLength={2000} rows={3} /></label>}
    <div className="actions"><button type="button" className="secondary" onClick={cancel} disabled={busy}>Cancel</button>
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : item ? 'Save changes' : 'Report incident'}</button></div>
  </form>;
}

const metrics = [
  ['total', 'Total incidents', 'All reported incidents', Layers3],
  ['active', 'Active incidents', 'Open or investigating', Radio],
  ['critical', 'Critical active', 'Requires urgent attention', AlertTriangle],
  ['resolved', 'Resolved', 'Incidents closed', CheckCircle2],
];
const colors = ['#cb615f', '#d5a053', '#8580bc', '#559c87'];

function duration(ms) {
  if (ms === null) return '—';
  if (ms < 60000) return '<1 min';
  const minutes = Math.round(ms / 60000);
  return minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min';
}

export function Analytics({ stats }) {
  return <>
    <div className="metrics">{metrics.map(([key, label, caption, Icon]) => <article className={'metric ' + key} key={key}>
      <div><Icon size={18} /> {label}</div><strong>{stats?.[key] ?? '—'}</strong><small>{caption}</small></article>)}</div>
    <div className="analytics">
      <article className="panel chart"><h2>Incidents by severity</h2>
        {stats?.total ? <><div className="chart-area" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={stats.bySeverity} margin={{ top: 12, right: 10, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="#e8eeeb" />
            <XAxis dataKey="name" axisLine={false} tickLine={false} fontSize={12} />
            <YAxis allowDecimals={false} axisLine={false} tickLine={false} fontSize={12} />
            <Tooltip cursor={{ fill: '#edf3ef' }} />
            <Bar dataKey="count" name="Incidents" radius={[5, 5, 0, 0]} maxBarSize={58}>
              {stats.bySeverity.map((row, index) => <Cell key={row.name} fill={colors[index]} />)}
            </Bar>
          </BarChart></ResponsiveContainer></div>
          <ul className="sr-only">{stats.bySeverity.map(row => <li key={row.name}>{row.name}: {row.count}</li>)}</ul></>
          : <p className="empty">{stats ? 'Report an incident to see its severity here.' : 'Loading analytics…'}</p>}
      </article>
      <article className="panel summary"><h2>Resolution overview</h2><div className="duration">
        <strong>{duration(stats?.averageResolutionMs ?? null)}</strong><small>Mean time to resolution</small></div>
        {choices.status.map((name, index) => <div className="summary-row" key={name}><Badge value={name} /><strong>{stats?.byStatus[index].count ?? '—'}</strong></div>)}
      </article>
    </div>
  </>;
}

export function Register({ data, busy, open, onPage }) {
  if (!data) return <p className="empty">{busy ? 'Loading incidents…' : 'Incident data unavailable.'}</p>;
  return <>
    <div className="table-scroll" role="region" aria-label="Incident results" tabIndex={0} aria-busy={busy}><table><thead><tr>
      <th scope="col">Incident</th><th scope="col">Severity</th><th scope="col">Status</th><th scope="col">Reported</th>
    </tr></thead><tbody>{data.items.map(item => <tr key={item._id}>
      <td><button className="incident-link" onClick={() => open(item._id)}>{item.title}</button><small>{item.category}</small></td>
      <td><Badge value={item.severity} /></td><td><Badge value={item.status} /></td><td>{date(item.createdAt)}</td>
    </tr>)}</tbody></table></div>
    {!data.items.length && <p className="empty">No incidents match this view.</p>}
    {onPage && <div className="pagination"><div><span>{data.total} {data.total === 1 ? 'incident' : 'incidents'}</span>
      {data.total > data.pageSize && <small>Page {data.page} of {Math.ceil(data.total / data.pageSize)}</small>}</div><div className="actions">
      <button className="secondary" disabled={busy || data.page <= 1} onClick={() => onPage(data.page - 1)}>Previous</button>
      <button className="secondary" disabled={busy || data.page * data.pageSize >= data.total} onClick={() => onPage(data.page + 1)}>Next</button>
    </div></div>}
  </>;
}

export function Detail({ item, busy, edit, remove, addNote }) {
  const [note, setNote] = useState('');
  useEffect(() => setNote(''), [item.timeline.length]);
  return <div className="stack">
    <div className="detail-meta"><Badge value={item.severity} /><Badge value={item.status} /><span>{item.category}</span></div>
    <p className="preserve">{item.description}</p><small>Reported {date(item.createdAt)}</small>
    {item.resolvedAt && <div className="duration"><strong>Resolved {date(item.resolvedAt)}</strong><p className="preserve">{item.resolutionNotes}</p></div>}
    <div className="detail-actions"><button className="secondary" disabled={busy} onClick={edit}>Edit incident</button>
      <button className="text-button delete-link" disabled={busy} onClick={remove}>Delete</button></div>
    <h3>Timeline</h3>
    <ol className="timeline">{[...item.timeline].reverse().map(event => <li key={event._id}>
      <strong>{event.kind}</strong><small>{date(event.at)}</small><p className="preserve">{event.message}</p></li>)}</ol>
    <form className="stack" onSubmit={event => { event.preventDefault(); addNote(note); }}>
      <label>Progress note<textarea rows={2} value={note} onChange={event => setNote(event.target.value)} maxLength={2000} required /></label>
      <div className="actions"><button className="primary" disabled={busy || !note.trim()}>Add note</button></div>
    </form>
  </div>;
}
