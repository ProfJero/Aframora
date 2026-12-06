import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Spinner, StatusBadge, toast } from '../../components/ui';
import { STATUS_LABELS, timeAgo } from '../../lib/format';
import { errorMessage, supabase } from '../../lib/supabase';
import type { ModerationStatus, UserRole } from '../../lib/types';

import { Icon, type IconName } from '../../components/icons';

/* One hue per metric: the KPI card, its chart and its bars share it, so colour = identity. */
type Tone = 'sky' | 'violet' | 'emerald' | 'amber' | 'rose' | 'slate';
const TONES: Record<Tone, { card: string; icon: string; bar: string; barHover: string }> = {
  sky: { card: 'bg-sky-50 ring-sky-100', icon: 'bg-sky-500 text-white', bar: '#0284c7', barHover: '#075985' },
  violet: { card: 'bg-violet-50 ring-violet-100', icon: 'bg-violet-500 text-white', bar: '#7c3aed', barHover: '#5b21b6' },
  emerald: { card: 'bg-emerald-50 ring-emerald-100', icon: 'bg-emerald-600 text-white', bar: '#059669', barHover: '#065f46' },
  amber: { card: 'bg-amber-50 ring-amber-100', icon: 'bg-amber-500 text-white', bar: '#d97706', barHover: '#92400e' },
  rose: { card: 'bg-rose-50 ring-rose-100', icon: 'bg-rose-500 text-white', bar: '#e11d48', barHover: '#9f1239' },
  slate: { card: 'bg-white ring-stone-200', icon: 'bg-stone-800 text-white', bar: '#15803d', barHover: '#14532d' },
};
const BAR = '#15803d';

interface DailyRow {
  day: string;
  visitors: number;
  listing_views: number;
  contacts: number;
  signups: number;
  new_listings: number;
  approvals: number;
}

export interface OverviewData {
  days: number;
  totals: {
    users: number;
    students: number;
    providers: number;
    admins: number;
    listings: number;
    live: number;
    live_fresh: number;
    beds_listed: number;
    pending_review: number;
    open_reports: number;
    avg_review_hours: number | null;
  };
  period: Record<string, number>;
  daily: DailyRow[];
  listings_by_status: Partial<Record<ModerationStatus, number>>;
  freshness: { fresh: number; needs_confirmation: number; hidden_stale: number };
  areas: { name: string; live: number; median_year_price: number | null; contacts: number; views: number }[];
  top_listings: { id: string; title: string; moderation_status: ModerationStatus; views: number; contacts: number }[];
  referrers: { source: string; visitors: number }[];
  devices: Record<string, number>;
  channels: Record<string, number>;
}

export function OverviewPanel({ onGo }: { onGo: (tab: 'review' | 'reports') => void }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    supabase.rpc('admin_overview', { p_days: days }).then(({ data, error }) => {
      if (error) setError(errorMessage(error));
      else setData(data as OverviewData);
    });
  }, [days]);

  if (error) return <Alert kind="error">{error}</Alert>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-500">Visitor counts are anonymous: no IP addresses or cookies are stored.</p>
        <div className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5 text-sm" role="group" aria-label="Period">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-md px-3 py-1.5 font-medium ${days === d ? 'bg-brand-800 text-white' : 'text-stone-700 hover:bg-stone-100'}`}
            >
              {d} days
            </button>
          ))}
        </div>
      </div>

      {!data ? (
        <Spinner />
      ) : (
        <>
          {(data.totals.pending_review > 0 || data.totals.open_reports > 0) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {data.totals.pending_review > 0 && (
                <button onClick={() => onGo('review')} className="card flex items-center justify-between border-amber-300 bg-amber-50 p-4 text-left">
                  <span>
                    <strong>{data.totals.pending_review}</strong> listing{data.totals.pending_review === 1 ? '' : 's'} waiting for review
                  </span>
                  <span className="text-sm font-medium text-amber-900">Review →</span>
                </button>
              )}
              {data.totals.open_reports > 0 && (
                <button onClick={() => onGo('reports')} className="card flex items-center justify-between border-red-300 bg-red-50 p-4 text-left">
                  <span>
                    <strong>{data.totals.open_reports}</strong> open report{data.totals.open_reports === 1 ? '' : 's'}
                  </span>
                  <span className="text-sm font-medium text-red-900">Handle →</span>
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi tone="sky" icon="users" label="Visitors" value={data.period.visitors} prev={data.period.visitors_prev} days={days} />
            <Kpi tone="violet" icon="eye" label="Listing views" value={data.period.listing_views} prev={data.period.listing_views_prev} days={days} />
            <Kpi tone="emerald" icon="phone" label="Contacts made" value={data.period.contacts} prev={data.period.contacts_prev} days={days} hint="WhatsApp + call taps" />
            <Kpi tone="amber" icon="userPlus" label="New sign-ups" value={data.period.signups} prev={data.period.signups_prev} days={days} />
            <Kpi tone="rose" icon="building" label="New listings" value={data.period.new_listings} prev={data.period.new_listings_prev} days={days} />
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            <Mini icon="home" label="Live listings" value={data.totals.live} />
            <Mini icon="check" label="Live & fresh" value={data.totals.live_fresh} />
            <Mini icon="bed" label="Free beds listed" value={data.totals.beds_listed} />
            <Mini icon="briefcase" label="Providers" value={data.totals.providers} />
            <Mini icon="users" label="Registered users" value={data.totals.users} />
            <Mini icon="clock" label="Avg. review time" value={data.totals.avg_review_hours === null ? '—' : `${data.totals.avg_review_hours} h`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard tone="sky" title="Visitors per day" rows={data.daily} field="visitors" />
            <ChartCard tone="emerald" title="Contacts per day" subtitle="Students tapping WhatsApp or Call" rows={data.daily} field="contacts" />
            <ChartCard tone="violet" title="Listing views per day" rows={data.daily} field="listing_views" />
            <ChartCard tone="amber" title="Sign-ups per day" rows={data.daily} field="signups" />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="card p-4">
              <h3 className="font-semibold">Listings by status</h3>
              <HBarList
                items={(Object.keys(STATUS_LABELS) as ModerationStatus[])
                  .filter((s) => data.listings_by_status[s])
                  .map((s) => ({ label: STATUS_LABELS[s], value: data.listings_by_status[s] ?? 0 }))}
                empty="No listings yet"
              />
            </div>
            <div className="card p-4">
              <h3 className="font-semibold">Freshness of live listings</h3>
              <p className="text-xs text-stone-500">Providers must reconfirm availability regularly.</p>
              <HBarList
                items={[
                  { label: 'Fresh', value: data.freshness.fresh },
                  { label: 'Needs reconfirming', value: data.freshness.needs_confirmation },
                  { label: 'Hidden (stale)', value: data.freshness.hidden_stale },
                ]}
                empty="No live listings yet"
              />
            </div>
            <div className="card p-4">
              <h3 className="font-semibold">How students got in touch</h3>
              <HBarList
                items={Object.entries(data.channels).map(([k, v]) => ({ label: k === 'whatsapp' ? 'WhatsApp' : k === 'phone' ? 'Phone call' : k, value: v }))}
                empty="No contacts in this period"
              />
              <h3 className="mt-5 font-semibold">Devices</h3>
              <HBarList
                items={Object.entries(data.devices).map(([k, v]) => ({ label: k[0].toUpperCase() + k.slice(1), value: v }))}
                empty="No visits in this period"
              />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card overflow-hidden">
              <h3 className="p-4 pb-2 font-semibold">Areas</h3>
              <table className="w-full text-sm">
                <thead className="bg-stone-50 text-left text-xs text-stone-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Area</th>
                    <th className="px-2 py-2 text-right font-medium">Live</th>
                    <th className="px-2 py-2 text-right font-medium">Median / yr</th>
                    <th className="px-2 py-2 text-right font-medium">Views</th>
                    <th className="px-4 py-2 text-right font-medium">Contacts</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {data.areas.map((a) => (
                    <tr key={a.name} className="border-t border-stone-100">
                      <td className="px-4 py-2">{a.name}</td>
                      <td className="px-2 py-2 text-right">{a.live}</td>
                      <td className="px-2 py-2 text-right">{a.median_year_price ? `GH₵${Math.round(a.median_year_price).toLocaleString()}` : '—'}</td>
                      <td className="px-2 py-2 text-right">{a.views}</td>
                      <td className="px-4 py-2 text-right">{a.contacts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-4 py-2 text-xs text-stone-500">Areas with demand (views) but few live listings are where to recruit providers.</p>
            </div>
            <div className="space-y-4">
              <div className="card overflow-hidden">
                <h3 className="p-4 pb-2 font-semibold">Top listings</h3>
                {data.top_listings.length === 0 ? (
                  <p className="px-4 pb-4 text-sm text-stone-500">No views or contacts yet in this period.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-stone-50 text-left text-xs text-stone-500">
                      <tr>
                        <th className="px-4 py-2 font-medium">Listing</th>
                        <th className="px-2 py-2 text-right font-medium">Views</th>
                        <th className="px-4 py-2 text-right font-medium">Contacts</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {data.top_listings.map((l) => (
                        <tr key={l.id} className="border-t border-stone-100">
                          <td className="px-4 py-2">
                            <Link to={`/listing/${l.id}`} className="font-medium hover:underline">
                              {l.title}
                            </Link>{' '}
                            {l.moderation_status !== 'published' && <StatusBadge status={l.moderation_status} />}
                          </td>
                          <td className="px-2 py-2 text-right">{l.views}</td>
                          <td className="px-4 py-2 text-right">{l.contacts}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="card p-4">
                <h3 className="font-semibold">Where visitors come from</h3>
                <HBarList items={data.referrers.map((r) => ({ label: r.source, value: r.visitors }))} empty="No visits in this period" />
                <p className="mt-2 text-xs text-stone-500">{data.period.searches.toLocaleString()} searches in this period.</p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, prev, days, hint, tone, icon }: { label: string; value: number; prev: number; days: number; hint?: string; tone: Tone; icon: IconName }) {
  const diff = value - prev;
  const pct = prev > 0 ? Math.round((diff / prev) * 100) : null;
  const t = TONES[tone];
  return (
    <div className={`rounded-2xl p-4 ring-1 ${t.card}`}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-stone-700">{label}</p>
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${t.icon}`}>
          <Icon name={icon} className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-stone-900">{value.toLocaleString()}</p>
      <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-stone-600">
        {diff === 0 ? (
          <span className="whitespace-nowrap rounded-full bg-white/70 px-1.5 py-0.5 font-medium text-stone-600">No change</span>
        ) : (
          <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 font-semibold ${diff > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
            {diff > 0 ? '▲ +' : '▼ '}
            {pct === null ? diff.toLocaleString() : `${pct}%`}
          </span>
        )}
        <span className="whitespace-nowrap">vs previous {days} days</span>
      </p>
      {hint && <p className="mt-0.5 text-xs text-stone-500">{hint}</p>}
    </div>
  );
}

function Mini({ label, value, icon }: { label: string; value: number | string; icon: IconName }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-800">
        <Icon name={icon} className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-lg font-bold leading-tight tabular-nums text-stone-900">{typeof value === 'number' ? value.toLocaleString() : value}</p>
        <p className="truncate text-xs text-stone-500">{label}</p>
      </div>
    </div>
  );
}

function HBarList({ items, empty }: { items: { label: string; value: number }[]; empty: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.some((i) => i.value > 0)) return <p className="mt-3 text-sm text-stone-500">{empty}</p>;
  return (
    <ul className="mt-3 space-y-2">
      {items.map((i) => (
        <li key={i.label} className="text-sm">
          <div className="flex justify-between gap-2">
            <span className="truncate text-stone-700">{i.label}</span>
            <span className="tabular-nums font-medium text-stone-900">{i.value.toLocaleString()}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-stone-100">
            <div className="h-2 rounded-full" style={{ width: `${(i.value / max) * 100}%`, background: BAR }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const fmtDay = (d: string, long = false) =>
  new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });

function ChartCard({ title, subtitle, rows, field, tone }: { title: string; subtitle?: string; rows: DailyRow[]; field: keyof Omit<DailyRow, 'day'>; tone: Tone }) {
  const { bar: BAR_C, barHover: BAR_HOVER_C } = TONES[tone];
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [hover, setHover] = useState<number | null>(null);
  const values = useMemo(() => rows.map((r) => Number(r[field]) || 0), [rows, field]);
  const total = values.reduce((a, b) => a + b, 0);
  const max = Math.max(...values, 0);
  // Round the axis top up to a "nice" number.
  const top = useMemo(() => {
    if (max <= 4) return 4;
    const mag = 10 ** Math.floor(Math.log10(max));
    return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((t) => t >= max) ?? max;
  }, [max]);

  const W = 640;
  const H = 180;
  const padL = 32;
  const padB = 22;
  const padT = 8;
  const plotW = W - padL - 4;
  const plotH = H - padB - padT;
  const slot = plotW / Math.max(1, values.length);
  const barW = Math.max(2, slot - 2);
  const labelEvery = Math.ceil(values.length / 6);

  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: BAR_C }} aria-hidden />
            {title}
          </h3>
          <p className="text-xs text-stone-500">
            {subtitle ? `${subtitle} · ` : ''}
            {total.toLocaleString()} total
          </p>
        </div>
        <button className="text-xs font-medium text-brand-800 underline" onClick={() => setView((v) => (v === 'chart' ? 'table' : 'chart'))}>
          {view === 'chart' ? 'Table view' : 'Chart view'}
        </button>
      </div>

      {view === 'table' ? (
        <div className="mt-3 max-h-52 overflow-y-auto">
          <table className="w-full text-sm tabular-nums">
            <tbody>
              {rows
                .slice()
                .reverse()
                .map((r) => (
                  <tr key={r.day} className="border-t border-stone-100">
                    <td className="py-1 text-stone-600">{fmtDay(r.day, true)}</td>
                    <td className="py-1 text-right font-medium">{Number(r[field]).toLocaleString()}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative mt-3">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${title}: ${total} total over ${values.length} days`} onMouseLeave={() => setHover(null)}>
            {[0, 0.5, 1].map((t) => {
              const y = padT + plotH - t * plotH;
              return (
                <g key={t}>
                  <line x1={padL} x2={W - 4} y1={y} y2={y} stroke="#e7e5e4" strokeWidth={1} />
                  <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="11" fill="#78716c">
                    {Math.round(top * t)}
                  </text>
                </g>
              );
            })}
            {values.map((v, i) => {
              const h = (v / top) * plotH;
              const x = padL + i * slot + (slot - barW) / 2;
              const y = padT + plotH - h;
              const r = Math.min(4, barW / 2, h);
              return (
                <g key={rows[i].day}>
                  {v > 0 && (
                    <path
                      d={`M${x},${padT + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${padT + plotH} Z`}
                      fill={hover === i ? BAR_HOVER_C : BAR_C}
                    />
                  )}
                  {/* hit target wider and taller than the bar */}
                  <rect x={padL + i * slot} y={padT} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
                  {i % labelEvery === 0 && (
                    <text x={padL + i * slot + slot / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#78716c">
                      {fmtDay(rows[i].day)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs shadow-md"
              style={{ left: `${((padL + hover * slot + slot / 2) / W) * 100}%` }}
            >
              <div className="text-stone-500">{fmtDay(rows[hover].day, true)}</div>
              <div className="font-semibold tabular-nums text-stone-900">
                {values[hover].toLocaleString()} {title.toLowerCase().replace(' per day', '')}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------- */

interface ActivityRow {
  at: string;
  kind: string;
  summary: string;
  listing_id: string | null;
  actor: string | null;
}

const KIND_STYLE: Record<string, string> = {
  signup: 'bg-sky-100 text-sky-800',
  provider: 'bg-violet-100 text-violet-800',
  submitted: 'bg-amber-100 text-amber-800',
  moderation: 'bg-brand-100 text-brand-900',
  report: 'bg-red-100 text-red-700',
  admin: 'bg-stone-200 text-stone-800',
};

export function ActivityPanel() {
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [kind, setKind] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    supabase.rpc('admin_activity', { p_limit: 150 }).then(({ data, error }) => {
      if (error) setError(errorMessage(error));
      setRows((data as ActivityRow[]) ?? []);
    });
  }, []);
  useEffect(load, [load]);

  const kinds = [...new Set(rows?.map((r) => r.kind) ?? [])];
  const shown = rows?.filter((r) => !kind || r.kind === kind);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Filter activity">
          <option value="">All activity</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <button className="btn btn-secondary btn-sm" onClick={load}>
          Refresh
        </button>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      {!rows && <Spinner />}
      {shown?.length === 0 && <p className="text-sm text-stone-500">No activity yet.</p>}
      <ol className="card divide-y divide-stone-100">
        {shown?.map((r, i) => (
          <li key={`${r.at}-${i}`} className="flex items-start gap-3 px-4 py-3 text-sm">
            <span className={`badge mt-0.5 shrink-0 ${KIND_STYLE[r.kind] ?? 'bg-stone-100 text-stone-700'}`}>{r.kind}</span>
            <div className="min-w-0 flex-1">
              <p className="text-stone-800">
                {r.summary}
                {r.listing_id && (
                  <>
                    {' '}
                    <Link to={`/listing/${r.listing_id}`} className="text-brand-800 underline">
                      view
                    </Link>
                  </>
                )}
              </p>
              {r.actor && <p className="text-xs text-stone-500">by {r.actor}</p>}
            </div>
            <time className="shrink-0 text-xs text-stone-500" dateTime={r.at} title={new Date(r.at).toLocaleString()}>
              {timeAgo(r.at)}
            </time>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ----------------------------------------------------------------------- */

interface UserRow {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  created_at: string;
  last_sign_in_at: string | null;
  confirmed: boolean;
  provider_name: string | null;
  listings: number;
}

export function UsersPanel({ myId }: { myId?: string }) {
  const [q, setQ] = useState('');
  const [role, setRole] = useState<UserRole | ''>('');
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((search: string) => {
    supabase.rpc('admin_users', { p_search: search.trim() || null, p_limit: 200 }).then(({ data, error }) => {
      if (error) setError(errorMessage(error));
      setRows((data as UserRow[]) ?? []);
    });
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(q), 250);
    return () => clearTimeout(t);
  }, [q, load]);

  const changeRole = async (u: UserRow, next: UserRole) => {
    if (next === u.role) return;
    if (next === 'admin' && !confirm(`Make ${u.email} an admin? They will be able to moderate and see all platform data.`)) return;
    const { error } = await supabase.rpc('admin_set_role', { p_user: u.id, p_role: next });
    if (error) return setError(errorMessage(error));
    toast(`${u.email} is now ${next}`);
    load(q);
  };

  const shown = rows?.filter((r) => !role || r.role === role);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search email or name" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto" value={role} onChange={(e) => setRole(e.target.value as UserRole | '')} aria-label="Filter by role">
          <option value="">All roles</option>
          <option value="student">Students</option>
          <option value="provider">Providers</option>
          <option value="admin">Admins</option>
        </select>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      {!rows && <Spinner />}
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs text-stone-500">
            <tr>
              <th className="px-3 py-2 font-medium">User</th>
              <th className="px-3 py-2 font-medium">Role</th>
              <th className="px-3 py-2 font-medium">Listings</th>
              <th className="px-3 py-2 font-medium">Joined</th>
              <th className="px-3 py-2 font-medium">Last sign-in</th>
            </tr>
          </thead>
          <tbody>
            {shown?.map((u) => (
              <tr key={u.id} className="border-t border-stone-100 align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{u.full_name || u.provider_name || '—'}</div>
                  <div className="text-xs text-stone-500">
                    {u.email}
                    {!u.confirmed && <span className="ml-1 text-amber-700">(email not confirmed)</span>}
                  </div>
                  {u.provider_name && u.full_name && <div className="text-xs text-stone-500">Provider: {u.provider_name}</div>}
                </td>
                <td className="px-3 py-2">
                  <select className="rounded-md border border-stone-300 bg-white px-2 py-1 text-xs" value={u.role} disabled={u.id === myId} onChange={(e) => changeRole(u, e.target.value as UserRole)} aria-label={`Role for ${u.email}`}>
                    <option value="student">Student</option>
                    <option value="provider">Provider</option>
                    <option value="admin">Admin</option>
                  </select>
                </td>
                <td className="px-3 py-2 tabular-nums">{u.listings}</td>
                <td className="px-3 py-2 text-xs text-stone-600">{timeAgo(u.created_at)}</td>
                <td className="px-3 py-2 text-xs text-stone-600">{u.last_sign_in_at ? timeAgo(u.last_sign_in_at) : 'never'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-stone-500">Role changes are logged. You can't change your own role.</p>
    </div>
  );
}
