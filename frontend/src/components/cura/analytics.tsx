'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, RefreshCw, ChartNoAxesCombined, CalendarDays } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useRouter } from 'next/navigation';
import { api, localDate, addDays, label, formatDate, formatTime } from '@/api/clinic';
import { useClinic, ErrorBox, PageLoading, Empty } from './provider';
import { DemandHeatmap } from './demand-heatmap';
interface Group {
    key: string;
    count: number;
}
interface Analytics { backlogAge: Group[]; supportStatus: Group[]; demandHours: Group[];
    from: string;
    to: string;
    refreshedAt: string;
    demo: boolean;
    counts: {
        appointments: number;
        attended: number;
        noShows: number;
        attendanceDenominator: number;
        unknownAttendance: number;
        backlog: number;
        totalOpenBacklog?: number;
        requests: number;
    };
    sources: Group[];
    attendance: Group[];
    demand: Group[];
    assistant: Group[];
    support: Group[];
    firstResponseHours: number | null;
    responseCount: number;
    resolutionHours: number | null;
    resolutionCount: number;
    resolutionEvents: number;
    reopens: number;
}
function Bars({ rows, href, title }: {
    rows: Group[];
    href: (row: Group) => string;
    title: string;
}) {
    const router = useRouter();
    if (!rows.length) {
        return <Empty title="No recorded data for this period"><p>Workflow events will appear as real bookings and requests are saved.</p></Empty>;
    }
    const chartData = rows.map(r => ({
        key: r.key,
        name: label(r.key),
        count: r.count,
        url: href(r),
    }));
    const chartHeight = Math.max(180, Math.min(340, rows.length * 42 + 48));
    return (
      <div className="space-y-3" aria-label={title}>
        <div style={{ width: '100%', height: chartHeight, minWidth: 0 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
              <XAxis type="number" allowDecimals={false} tick={{ fill: '#64748B', fontSize: 12 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
              <YAxis type="category" dataKey="name" width={132} tick={{ fill: '#0F172A', fontSize: 12, fontWeight: 500 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: '#F1F5F9' }}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#CBD5E1',
                  borderRadius: 10,
                  fontSize: 12,
                  color: '#0F172A',
                  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
                }}
                formatter={value => [Number(value ?? 0), 'Count']}
              />
              <Bar
                dataKey="count"
                fill="#2563EB"
                radius={[0, 6, 6, 0]}
                barSize={22}
                isAnimationActive={false}
                className="cursor-pointer"
                onClick={entry => {
                  const url = (entry as unknown as { url?: string })?.url;
                  if (url) router.push(url);
                }}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <details className="chart-table">
          <summary>Table view &amp; record links</summary>
          <table className="records-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Count</th>
                <th>Records</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key}>
                  <td>{label(r.key)}</td>
                  <td className="tabular-nums">{r.count}</td>
                  <td>
                    <Link className="text-link" href={href(r)}>
                      Open <ArrowUpRight size={13} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    );
}
export function StaffAnalytics() {
    const { actor, clinic } = useClinic();
    const [from, setFrom] = useState(addDays(localDate(), -29));
    const [to, setTo] = useState(localDate());
    const [doctor, setDoctor] = useState('');
    const [tab, setTab] = useState('appointments');
    const [data, setData] = useState<Analytics | null>(null);
    const [error, setError] = useState('');
    const [refresh, setRefresh] = useState(0);
    const q = new URLSearchParams({ from, to });
    if (doctor)
        q.set('doctorId', doctor);
    useEffect(() => { if (actor?.role !== 'manager')
        return; const query = new URLSearchParams({ from, to }); if (doctor)
        query.set('doctorId', doctor); void api<Analytics>(`/analytics?${query}`).then(setData).catch(e => setError(e.message)); }, [from, to, doctor, actor, refresh]);
    const appointments = (extra = '') => `/staff/appointments?view=list&${q}&${extra}`;
    const requests = (extra = '') => `/staff/requests?${new URLSearchParams({ from, to })}&${extra}`;
    const events = (type = '', date?: string) => `/staff/analytics/records?${new URLSearchParams({ from: date || from, to: date || to, ...(doctor ? { doctorId: doctor } : {}), ...(type ? { type } : {}) })}`;
    if (actor?.role !== 'manager')
        return <ErrorBox message="Operational analytics are available to the clinic manager. This does not grant clinical-record access."/>;
    return <><div className="staff-page-heading"><div><span className="eyebrow">The records behind the numbers</span><h1>Clinic analytics</h1><p>Operational signals, not assumptions. Every number opens its underlying records.</p></div><button className="btn outline" onClick={() => setRefresh(refresh + 1)}><RefreshCw size={15}/>Refresh data</button></div><div className="analytics-filters"><div><label htmlFor="analytics-from">From</label><input id="analytics-from" type="date" value={from} onChange={e => setFrom(e.target.value)}/></div><div><label htmlFor="analytics-to">To</label><input id="analytics-to" type="date" value={to} onChange={e => setTo(e.target.value)}/></div>{tab === 'appointments' && <div><label htmlFor="analytics-doctor">Doctor (appointment records)</label><select id="analytics-doctor" value={doctor} onChange={e => setDoctor(e.target.value)}><option value="">All doctors</option>{clinic?.doctors.map(d => <option value={d.id} key={d.id}>{d.name}</option>)}</select></div>}<button className="btn quiet small" onClick={() => { setFrom(addDays(localDate(), -6)); setTo(localDate()); }}>Last 7 days</button><button className="btn quiet small" onClick={() => { setFrom(addDays(localDate(), -29)); setTo(localDate()); }}>Last 30 days</button></div><div className="analytics-tabs">{['appointments', 'support', 'assistant'].map(t => <button className={t === tab ? 'active' : ''} key={t} onClick={() => setTab(t)}>{label(t)}</button>)}</div>{error && <ErrorBox message={error}/>} {!data ? <PageLoading /> : <><div className="analytics-data-note"><span>{formatDate(from, true)} – {formatDate(to, true)} · Clinic time</span><span>Refreshed {formatTime(data.refreshedAt)} · {data.demo ? 'Fictional demo workflow records' : 'Recorded clinic data'}</span></div>{tab === 'appointments' && <><p className="mb-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm text-[#334155]"><strong>Summary:</strong> {data.counts.appointments} scheduled appointments in this period ({data.counts.attended} completed and {data.counts.noShows} no-shows out of {data.counts.attendanceDenominator} known outcomes; {data.counts.unknownAttendance} still open or future).</p><div className="metric-grid"><Link href={appointments()} className="metric-card"><span>Scheduled appointments</span><strong>{data.counts.appointments}</strong><small>Scheduled date basis <ArrowUpRight size={13}/></small></Link><Link href={appointments('status=completed&knownAttendance=true')} className="metric-card"><span>Completed visits</span><strong>{data.counts.attended}</strong><small>Known attendance outcomes <ArrowUpRight size={13}/></small></Link><Link href={appointments('status=no_show&knownAttendance=true')} className="metric-card"><span>No-show rate</span><strong>{data.counts.attendanceDenominator ? `${(data.counts.noShows / data.counts.attendanceDenominator * 100).toFixed(1)}%` : '—'}</strong><small>{data.counts.noShows} / {data.counts.attendanceDenominator} known outcomes <ArrowUpRight size={13}/></small></Link><Link href={appointments('unknownAttendance=true')} className="metric-card"><span>Attendance still unknown</span><strong>{data.counts.unknownAttendance}</strong><small>Future or not yet classified <ArrowUpRight size={13}/></small></Link></div><div className="analytics-grid"><section className="staff-card"><div className="staff-card-header"><h2>Booking sources</h2><span className="subtle">One channel per saved booking</span></div><Bars title="Booking sources" rows={data.sources} href={r => appointments(`source=${r.key}`)}/></section><section className="staff-card"><div className="staff-card-header"><h2>Attendance & visit status</h2><CalendarDays size={17}/></div><Bars title="Appointment statuses" rows={data.attendance} href={r => appointments(`status=${r.key}`)}/></section></div><section className="staff-card demand-chart"><div className="staff-card-header"><div><h2>Incoming booking demand</h2><p>Drafts started · event date, not appointment date</p></div><Link href={events('booking_started')} className="text-link">All demand records <ArrowUpRight size={14}/></Link></div><Bars title="Drafts started by date" rows={data.demand} href={r => events('booking_started', r.key)}/></section><section className="staff-card"><div className="staff-card-header"><h2>When patients start booking</h2><span className="subtle">Creation weekday / hour · IST</span></div><DemandHeatmap rows={data.demandHours} href={(day, hour) => events('booking_started') + `&weekday=${day}&hour=${String(hour).padStart(2,'0')}`}/></section><div className="staff-notice">No-show rate uses completed + no-show visits with known outcomes. Future, cancelled and unclassified visits are excluded. AI-assisted bookings count once even if the patient finishes by clicking.</div></>}{tab === 'support' && <><p className="mb-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm text-[#334155]"><strong>Summary:</strong> {data.counts.requests} permitted support requests opened in this period; {data.counts.backlog} remain unresolved in cohort ({data.counts.totalOpenBacklog ?? data.counts.backlog} total live open backlog){data.firstResponseHours !== null ? `, with mean first human response in ${data.firstResponseHours.toFixed(1)} hours` : ''}.</p><div className="metric-grid"><Link href={requests()} className="metric-card"><span>Incoming support requests</span><strong>{data.counts.requests}</strong><small>Creation-date cohort <ArrowUpRight size={13}/></small></Link><Link href="/staff/requests?open=true" className="metric-card"><span>Total live open backlog</span><strong>{data.counts.totalOpenBacklog ?? data.counts.backlog}</strong><small>{data.counts.backlog} from selected period <ArrowUpRight size={13}/></small></Link><Link href={requests('responded=true')} className="metric-card"><span>First human response</span><strong>{data.firstResponseHours === null ? '—' : `${data.firstResponseHours.toFixed(1)}h`}</strong><small>{data.responseCount} human responses · mean <ArrowUpRight size={13}/></small></Link><Link href={requests('resolved=true')} className="metric-card"><span>Time to resolution</span><strong>{data.resolutionHours === null ? '—' : `${data.resolutionHours.toFixed(1)}h`}</strong><small>{data.resolutionCount} resolved records · mean <ArrowUpRight size={13}/></small></Link></div><div className="analytics-grid"><section className="staff-card"><div className="staff-card-header"><h2>Support categories</h2></div><Bars title="Support requests by category" rows={data.support} href={r => requests(`category=${r.key}`)}/></section><section className="staff-card"><div className="staff-card-header"><h2>Resolution events</h2><ChartNoAxesCombined size={19}/></div><div className="event-metrics"><Link href={events('request_resolved')}><span>Resolution events in period</span><strong>{data.resolutionEvents}</strong><ArrowUpRight size={15}/></Link><Link href={events('request_reopened')}><span>Reopened requests in period</span><strong>{data.reopens}</strong><ArrowUpRight size={15}/></Link></div><p className="chart-footnote">Event-date basis. A reopen preserves the original opening time. AI acknowledgements never count as a human response or resolution.</p></section></div></>}{tab === 'support' && <div className="analytics-grid"><section className="staff-card"><div className="staff-card-header"><h2>Backlog age</h2></div><Bars title="Open backlog by age" rows={data.backlogAge} href={r => requests(`open=true&age=${r.key}`)}/></section><section className="staff-card"><div className="staff-card-header"><h2>Support status</h2></div><Bars title="Support by status" rows={data.supportStatus} href={r => requests(`status=${r.key}`)}/></section></div>}{tab === 'assistant' && <><p className="mb-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm text-[#334155]"><strong>Summary:</strong> {data.assistant.reduce((sum, r) => sum + r.count, 0)} recorded assistant milestone events in this period (zero transcripts or audio stored).</p><section className="staff-card"><div className="staff-card-header"><div><h2>Assistant workflow outcomes</h2><p>Recorded events · no conversation transcripts</p></div></div><Bars title="Assistant workflow events" rows={data.assistant} href={r => events(r.key)}/></section><div className="staff-notice">These counts are technical/operational outcomes, not inferred satisfaction or clinical quality. Voice failure and manual switch are explicit events; “thanks” does not imply resolution. No patient details are displayed in aggregate cards.</div></>}</>}</>;
}
export function AnalyticsRecords({ filter }: {
    filter: Record<string, string>;
}) { const [rows, setRows] = useState<{
    id: string;
    type: string;
    at: string;
    recordId?: string;
    doctorId?: string;
    reason?: string;
}[]>([]); const [error, setError] = useState(''); const query = new URLSearchParams(filter).toString(); useEffect(() => { void api<typeof rows>(`/events?${query}`).then(setRows).catch(e => setError(e.message)); }, [query]); return <><div className="staff-page-heading"><div><span className="eyebrow">Analytics drill-down</span><h1>Workflow records</h1><p>{filter.type ? label(filter.type) : 'All event types'} · {filter.from} – {filter.to}</p></div><Link className="text-link" href="/staff/analytics">← Analytics</Link></div>{error && <ErrorBox message={error}/>}<section className="staff-card"><div className="staff-card-header"><h2>{rows.length} matching events</h2><span className="subtle">No patient names or clinical content</span></div><div className="table-scroll"><table className="records-table"><thead><tr><th>Event</th><th>Date / time</th><th>Record ID</th><th>Reason</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td>{label(r.type)}</td><td>{formatDate(r.at, true)}<small>{formatTime(r.at)}</small></td><td>{r.recordId?.slice(0, 16) || 'Clinic-level'}</td><td>{r.reason ? label(r.reason) : '—'}</td></tr>)}</tbody></table></div>{!rows.length && <Empty title="No matching events"/>}</section></>; }
