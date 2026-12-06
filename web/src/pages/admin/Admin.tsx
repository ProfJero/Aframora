import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon, type IconName } from '../../components/icons';
import { Alert, FreshnessBadge, Spinner, StatusBadge, toast } from '../../components/ui';
import {
  PROVIDER_TYPE_LABELS,
  REPORT_REASON_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  formatDate,
  formatPrice,
  listingRef,
} from '../../lib/format';
import { errorMessage, photoUrl, supabase } from '../../lib/supabase';
import {
  LISTING_SELECT,
  type Area,
  type ListingFull,
  type ModerationStatus,
  type ProviderProfile,
  type ReportReason,
} from '../../lib/types';
import { useLookups } from '../../lib/useLookups';
import { useAuth } from '../../lib/auth';
import { ActivityPanel, OverviewPanel, UsersPanel } from './Overview';

type Tab = 'overview' | 'review' | 'reports' | 'listings' | 'providers' | 'users' | 'activity' | 'settings' | 'samples';

const NAV: { group: string; items: { tab: Tab; label: string; icon: IconName }[] }[] = [
  { group: '', items: [{ tab: 'overview', label: 'Overview', icon: 'chart' }] },
  {
    group: 'Moderation',
    items: [
      { tab: 'review', label: 'Review queue', icon: 'inbox' },
      { tab: 'reports', label: 'Reports', icon: 'flag' },
      { tab: 'listings', label: 'All listings', icon: 'home' },
    ],
  },
  {
    group: 'People',
    items: [
      { tab: 'providers', label: 'Providers', icon: 'briefcase' },
      { tab: 'users', label: 'Users', icon: 'users' },
    ],
  },
  {
    group: 'Platform',
    items: [
      { tab: 'activity', label: 'Activity', icon: 'activity' },
      { tab: 'samples', label: 'Sample data', icon: 'sparkles' },
      { tab: 'settings', label: 'Areas & settings', icon: 'settings' },
    ],
  },
];

const TITLES: Record<Tab, [string, string]> = {
  overview: ['Overview', 'How the platform is doing'],
  review: ['Review queue', 'New and edited listings waiting for a decision'],
  reports: ['Reports', 'Problems students have flagged'],
  listings: ['All listings', 'Every listing on the platform'],
  providers: ['Providers', 'Landlords, hostel managers and agents'],
  users: ['Users', 'Everyone with an account'],
  activity: ['Activity', 'What has happened recently'],
  samples: ['Sample data', 'Example listings for trying the platform'],
  settings: ['Areas & settings', 'Areas, freshness rules and limits'],
};

export default function Admin() {
  const { session, profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = (TITLES[params.get('tab') as Tab] ? params.get('tab') : 'overview') as Tab;
  const [drawer, setDrawer] = useState(false);
  const [counts, setCounts] = useState<{ pending: number; reports: number }>({ pending: 0, reports: 0 });

  const setTab = (t: Tab) => {
    setParams(t === 'overview' ? {} : { tab: t });
    setDrawer(false);
    window.scrollTo(0, 0);
  };

  const loadCounts = useCallback(async () => {
    const [p, r] = await Promise.all([
      supabase.from('listings').select('id', { count: 'exact', head: true }).eq('moderation_status', 'pending_review'),
      supabase.from('reports').select('id', { count: 'exact', head: true }).in('status', ['open', 'investigating']),
    ]);
    setCounts({ pending: p.count ?? 0, reports: r.count ?? 0 });
  }, []);
  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const badge = (t: Tab) => (t === 'review' ? counts.pending : t === 'reports' ? counts.reports : 0);

  const nav = (
    <nav aria-label="Dashboard" className="space-y-5">
      {NAV.map((g) => (
        <div key={g.group || 'main'}>
          {g.group && <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-stone-400">{g.group}</p>}
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const active = tab === it.tab;
              const n = badge(it.tab);
              return (
                <li key={it.tab}>
                  <button
                    onClick={() => setTab(it.tab)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${active ? 'bg-brand-800 text-white shadow-sm' : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'}`}
                  >
                    <Icon name={it.icon} className="h-[18px] w-[18px] shrink-0" />
                    <span className="flex-1 text-left">{it.label}</span>
                    {n > 0 && (
                      <span className={`rounded-full px-1.5 text-xs font-bold ${active ? 'bg-white/20 text-white' : it.tab === 'reports' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>{n}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const [title, subtitle] = TITLES[tab];

  return (
    <div className="mx-auto flex max-w-[1400px] gap-8 px-4 py-6 lg:px-6">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 lg:block">
        <div className="sticky top-20 space-y-6">
          <div className="rounded-xl bg-gradient-to-br from-brand-800 to-brand-900 p-4 text-white">
            <p className="text-xs text-brand-100">Owner dashboard</p>
            <p className="mt-0.5 truncate font-semibold">{profile?.full_name || session?.user.email}</p>
          </div>
          {nav}
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Dashboard menu">
          <div className="absolute inset-0 bg-stone-900/40" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-white p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <p className="font-semibold">Owner dashboard</p>
              <button onClick={() => setDrawer(false)} className="rounded-lg p-2 hover:bg-stone-100" aria-label="Close menu">
                <Icon name="x" />
              </button>
            </div>
            {nav}
          </div>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="mb-6 flex items-center gap-3">
          <button onClick={() => setDrawer(true)} className="rounded-lg border border-stone-200 bg-white p-2 lg:hidden" aria-label="Open dashboard menu" aria-expanded={drawer}>
            <Icon name="menu" />
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-stone-900 md:text-2xl">{title}</h1>
            <p className="text-sm text-stone-500">{subtitle}</p>
          </div>
        </div>

        {tab === 'overview' && <OverviewPanel onGo={setTab} />}
        {tab === 'review' && <ListingsPanel statuses={['pending_review']} onChange={loadCounts} expanded />}
        {tab === 'listings' && <ListingsPanel statuses={null} onChange={loadCounts} />}
        {tab === 'reports' && <ReportsPanel onChange={loadCounts} />}
        {tab === 'providers' && <ProvidersPanel />}
        {tab === 'users' && <UsersPanel myId={session?.user.id} />}
        {tab === 'activity' && <ActivityPanel />}
        {tab === 'samples' && <SamplePanel />}
        {tab === 'settings' && <SettingsPanel />}
      </div>
    </div>
  );
}

function SamplePanel() {
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { count } = await supabase.from('listings').select('id', { count: 'exact', head: true }).eq('is_demo', true);
    setCount(count ?? 0);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn: 'admin_delete_demo' | 'admin_load_demo') => {
    if (fn === 'admin_delete_demo' && !confirm('Delete all sample listings and the two sample provider accounts? Real listings are not affected.')) return;
    setBusy(true);
    const { data, error } = await supabase.rpc(fn);
    setBusy(false);
    if (error) return toast(errorMessage(error), 'error');
    toast(fn === 'admin_delete_demo' ? `${data} sample listings deleted` : `${data} sample listings added`);
    load();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <div className="card p-6">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <Icon name="sparkles" />
          </span>
          <div>
            <p className="text-3xl font-bold tabular-nums">{count ?? '…'}</p>
            <p className="text-sm text-stone-600">sample listings live on the site</p>
          </div>
        </div>
        <p className="mt-4 text-sm text-stone-600">
          Sample listings are example hostels and rooms around campus, so you and testers can try searching, filtering,
          the photo gallery and the listing page. They are marked <span className="badge bg-stone-100 text-stone-700">Sample</span>{' '}
          everywhere, their contact buttons are switched off, and they belong to two sample provider accounts that
          nobody can sign in to.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button className="btn btn-danger" disabled={busy || !count} onClick={() => run('admin_delete_demo')}>
            <Icon name="trash" className="h-4 w-4" /> Delete all sample data
          </button>
          <button className="btn btn-secondary" disabled={busy} onClick={() => run('admin_load_demo')}>
            <Icon name="sparkles" className="h-4 w-4" /> {count ? 'Restore missing samples' : 'Load sample data'}
          </button>
        </div>
      </div>
      <div className="card bg-amber-50 p-5 text-sm text-amber-900 ring-1 ring-amber-200">
        <p className="font-semibold">Before you launch</p>
        <p className="mt-1">Delete the sample data once real providers have added their places, so students only see real listings.</p>
        <p className="mt-3">You can also delete a single sample from <strong>All listings</strong>: open it and choose Delete permanently.</p>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------- */

function ListingsPanel({
  statuses,
  onChange,
  expanded = false,
}: {
  statuses: ModerationStatus[] | null;
  onChange: () => void;
  expanded?: boolean;
}) {
  const [filter, setFilter] = useState<ModerationStatus | ''>('');
  const [listings, setListings] = useState<ListingFull[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    let q = supabase.from('listings').select(LISTING_SELECT);
    if (statuses) q = q.in('moderation_status', statuses);
    else if (filter) q = q.eq('moderation_status', filter);
    const { data, error } = await q.order(statuses ? 'submitted_at' : 'updated_at', { ascending: !!statuses }).limit(200);
    if (error) setError(errorMessage(error));
    setListings((data as unknown as ListingFull[]) ?? []);
  }, [statuses?.join(','), filter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      {!statuses && (
        <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value as ModerationStatus | '')}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      )}
      {error && <Alert kind="error">{error}</Alert>}
      {!listings && <Spinner />}
      {listings?.length === 0 && <p className="text-sm text-stone-600">Nothing here. 🎉</p>}
      {listings?.map((l) => (
        <AdminListing key={l.id} listing={l} expanded={expanded} onDone={() => { load(); onChange(); }} />
      ))}
    </div>
  );
}

function AdminListing({ listing: l, expanded, onDone }: { listing: ListingFull; expanded: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(expanded);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { facilities } = useLookups();
  const photos = [...l.photos].sort((a, b) => a.sort_order - b.sort_order);

  const moderate = async (action: string) => {
    if (['reject', 'request_changes', 'suspend', 'remove'].includes(action) && !reason.trim()) {
      return setError('Write a reason first — the provider will see it.');
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('admin_moderate', { p_listing: l.id, p_action: action, p_reason: reason.trim() || null });
    setBusy(false);
    if (error) return setError(errorMessage(error));
    setReason('');
    toast(`Done: ${action.replace('_', ' ')}`);
    onDone();
  };

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={l.moderation_status} />
            {l.moderation_status === 'published' && <FreshnessBadge lastConfirmed={l.last_confirmed_at} availability={l.availability} />}
            {l.is_demo && <span className="badge bg-violet-100 text-violet-800">Sample</span>}
            <span className="text-xs text-stone-500">{listingRef(l.id)}</span>
          </div>
          <h3 className="mt-1 font-semibold">{l.title}</h3>
          <p className="text-sm text-stone-600">
            {TYPE_LABELS[l.accommodation_type]} · {l.area?.name ?? <em>Other: {l.area_other}</em>} · by{' '}
            {l.provider?.display_name ?? '—'} ({l.provider ? PROVIDER_TYPE_LABELS[l.provider.provider_type] : ''},{' '}
            {l.provider?.phone}{l.provider?.phone_verified ? ' ✓' : ''})
          </p>
          <p className="text-xs text-stone-500">
            Submitted {formatDate(l.submitted_at)} · updated {formatDate(l.updated_at)} · {photos.length} photos
          </p>
        </div>
        <button className="text-sm text-brand-800 underline" onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide details' : 'Show details'}
        </button>
      </div>

      {open && (
        <div className="mt-4 space-y-3 border-t border-stone-100 pt-4 text-sm">
          {photos.length > 0 && (
            <div className="flex gap-2 overflow-x-auto">
              {photos.map((p) => (
                <a key={p.id} href={photoUrl(p, 1600)} target="_blank" rel="noreferrer">
                  <img src={photoUrl(p, 400)} alt="" className="h-28 w-40 shrink-0 rounded object-cover" />
                </a>
              ))}
            </div>
          )}
          <p className="whitespace-pre-line text-stone-700">{l.description}</p>
          <p><strong>Location:</strong> {l.location_detail}{l.distance_note && ` · ${l.distance_note}`}</p>
          <ul className="list-disc pl-5">
            {l.room_types.map((r) => (
              <li key={r.id}>
                {r.label} ({r.occupants}/room): <strong>{formatPrice(r)}</strong>
                {r.available_beds !== null && ` · ${r.available_beds} beds free`}
              </li>
            ))}
          </ul>
          <p>
            <strong>Utilities:</strong> {l.utilities_included === null ? 'not stated' : l.utilities_included ? 'included' : 'separate'} ·{' '}
            <strong>Advance:</strong> {l.advance_note || 'not stated'}
          </p>
          {l.additional_charges && <p><strong>Other charges:</strong> {l.additional_charges}</p>}
          <p>
            <strong>Facilities:</strong>{' '}
            {facilities.filter((f) => l.facilities.some((x) => x.facility_id === f.id)).map((f) => f.name).join(', ') || '—'}
          </p>
          {l.moderation_note && <p><strong>Last note:</strong> {l.moderation_note}</p>}

          <textarea
            className="input"
            rows={2}
            placeholder="Reason / note to provider (required to reject, request changes, suspend or remove)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {error && <Alert kind="error">{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            {['pending_review', 'changes_requested', 'rejected'].includes(l.moderation_status) && (
              <>
                <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => moderate('approve')}>Approve & publish</button>
                <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => moderate('request_changes')}>Request changes</button>
                <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => moderate('reject')}>Reject</button>
              </>
            )}
            {['published', 'paused'].includes(l.moderation_status) && (
              <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => moderate('suspend')}>Suspend</button>
            )}
            {['suspended', 'removed'].includes(l.moderation_status) && (
              <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => moderate('reinstate')}>Reinstate</button>
            )}
            {l.moderation_status !== 'removed' && (
              <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => moderate('remove')}>Remove</button>
            )}
            <Link to={`/listing/${l.id}`} className="btn btn-secondary btn-sm" target="_blank">Preview page</Link>
            {l.is_demo && (
              <button
                className="btn btn-danger btn-sm"
                disabled={busy}
                onClick={async () => {
                  if (!confirm('Delete this sample listing permanently?')) return;
                  setBusy(true);
                  const { error } = await supabase.from('listings').delete().eq('id', l.id);
                  setBusy(false);
                  if (error) return setError(errorMessage(error));
                  toast('Sample listing deleted');
                  onDone();
                }}
              >
                Delete permanently
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------- */

interface Report {
  id: string;
  listing_id: string;
  reason: ReportReason;
  details: string | null;
  reporter_contact: string | null;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  resolution: string | null;
  created_at: string;
  listing: { title: string; moderation_status: ModerationStatus } | null;
}

function ReportsPanel({ onChange }: { onChange: () => void }) {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  const load = useCallback(async () => {
    let q = supabase.from('reports').select('*, listing:listings(title, moderation_status)').order('created_at', { ascending: false }).limit(200);
    if (!showClosed) q = q.in('status', ['open', 'investigating']);
    const { data } = await q;
    setReports((data as unknown as Report[]) ?? []);
  }, [showClosed]);
  useEffect(() => {
    load();
  }, [load]);

  const update = async (r: Report, status: Report['status'], resolution?: string) => {
    const { data: u } = await supabase.auth.getUser();
    await supabase
      .from('reports')
      .update({
        status,
        resolution: resolution ?? r.resolution,
        resolved_by: ['resolved', 'dismissed'].includes(status) ? u.user?.id : null,
        resolved_at: ['resolved', 'dismissed'].includes(status) ? new Date().toISOString() : null,
      })
      .eq('id', r.id);
    load();
    onChange();
  };

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show resolved & dismissed
      </label>
      {!reports && <Spinner />}
      {reports?.length === 0 && <p className="text-sm text-stone-600">No open reports.</p>}
      {reports?.map((r) => (
        <div key={r.id} className="card space-y-2 p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`badge ${r.reason === 'scam' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>{REPORT_REASON_LABELS[r.reason]}</span>
            <span className="badge bg-stone-100 text-stone-700">{r.status}</span>
            <span className="text-xs text-stone-500">{formatDate(r.created_at)}</span>
          </div>
          <p>
            <Link to={`/listing/${r.listing_id}`} target="_blank" className="font-medium text-brand-800 underline">
              {r.listing?.title ?? 'Listing'}
            </Link>{' '}
            {r.listing && <StatusBadge status={r.listing.moderation_status} />}
          </p>
          {r.details && <p className="whitespace-pre-line text-stone-700">{r.details}</p>}
          {r.reporter_contact && <p className="text-stone-500">Reporter contact: {r.reporter_contact}</p>}
          {r.resolution && <p className="text-stone-500">Resolution: {r.resolution}</p>}
          {['open', 'investigating'].includes(r.status) && (
            <div className="flex flex-wrap gap-2">
              {r.status === 'open' && <button className="btn btn-secondary btn-sm" onClick={() => update(r, 'investigating')}>Mark investigating</button>}
              <button className="btn btn-primary btn-sm" onClick={() => { const t = prompt('What action was taken?'); if (t) update(r, 'resolved', t); }}>Resolve</button>
              <button className="btn btn-secondary btn-sm" onClick={() => { const t = prompt('Why dismiss?'); if (t) update(r, 'dismissed', t); }}>Dismiss</button>
            </div>
          )}
        </div>
      ))}
      <p className="text-xs text-stone-500">To suspend the listing itself, open it from “All listings”.</p>
    </div>
  );
}

/* ----------------------------------------------------------------------- */

function ProvidersPanel() {
  const [providers, setProviders] = useState<(ProviderProfile & { profile: { full_name: string | null } | null })[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('provider_profiles')
      .select('*, profile:profiles(full_name)')
      .order('created_at', { ascending: false });
    if (error) setError(errorMessage(error));
    setProviders((data as never) ?? []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const set = async (p: ProviderProfile, args: { p_status?: 'active' | 'suspended'; p_phone_verified?: boolean }) => {
    let reason: string | null = null;
    if (args.p_status === 'suspended') {
      reason = prompt('Reason for suspending this provider (they will see it on their listings):');
      if (!reason) return;
    }
    const { error } = await supabase.rpc('admin_set_provider', { p_provider: p.user_id, ...args, p_reason: reason });
    if (error) setError(errorMessage(error));
    load();
  };

  return (
    <div className="space-y-3">
      {error && <Alert kind="error">{error}</Alert>}
      {!providers && <Spinner />}
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-stone-600">
            <tr>
              <th className="px-3 py-2">Provider</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Phone</th>
              <th className="px-3 py-2">Joined</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {providers?.map((p) => (
              <tr key={p.user_id} className="border-t border-stone-100 align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{p.display_name}</div>
                  <div className="text-xs text-stone-500">{p.profile?.full_name} · {p.email}</div>
                  {p.status === 'suspended' && <span className="badge bg-red-100 text-red-700">Suspended</span>}
                </td>
                <td className="px-3 py-2">
                  {PROVIDER_TYPE_LABELS[p.provider_type]}
                  {p.agent_licence_no && <div className="text-xs text-stone-500">Licence {p.agent_licence_no}</div>}
                </td>
                <td className="px-3 py-2">
                  {p.phone} {p.phone_verified && <span className="text-brand-700">✓</span>}
                  {p.whatsapp && <div className="text-xs text-stone-500">WA {p.whatsapp}</div>}
                </td>
                <td className="px-3 py-2">{formatDate(p.created_at)}</td>
                <td className="space-x-1 space-y-1 px-3 py-2">
                  <button className="btn btn-secondary btn-sm" onClick={() => set(p, { p_phone_verified: !p.phone_verified })}>
                    {p.phone_verified ? 'Unverify phone' : 'Mark phone verified'}
                  </button>
                  {p.status === 'active' ? (
                    <button className="btn btn-sm text-red-700 hover:bg-red-50" onClick={() => set(p, { p_status: 'suspended' })}>Suspend</button>
                  ) : (
                    <button className="btn btn-secondary btn-sm" onClick={() => set(p, { p_status: 'active' })}>Reactivate</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-stone-500">
        Mark a phone verified only after calling the number and confirming the person manages the property.
      </p>
    </div>
  );
}

/* ----------------------------------------------------------------------- */

function SettingsPanel() {
  const [areas, setAreas] = useState<Area[]>([]);
  const [settings, setSettings] = useState<Record<string, number>>({});
  const [newArea, setNewArea] = useState('');
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const lookups = useLookups(true);

  const load = useCallback(async () => {
    const [a, s] = await Promise.all([
      supabase.from('areas').select('*').order('sort_order').order('name'),
      supabase.from('app_settings').select('key, value'),
    ]);
    setAreas((a.data as Area[]) ?? []);
    const out: Record<string, number> = {};
    (s.data ?? []).forEach((r: { key: string; value: unknown }) => (out[r.key] = Number(r.value)));
    setSettings(out);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const saveSetting = async (key: string) => {
    const { error } = await supabase.from('app_settings').update({ value: settings[key], updated_at: new Date().toISOString() }).eq('key', key);
    setMsg(error ? { kind: 'error', text: errorMessage(error) } : { kind: 'success', text: 'Setting saved.' });
  };

  const addArea = async () => {
    const name = newArea.trim();
    if (!name) return;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const { error } = await supabase.from('areas').insert({ name, slug, sort_order: 50 });
    if (error) return setMsg({ kind: 'error', text: errorMessage(error) });
    setNewArea('');
    lookups.invalidate();
    load();
  };

  const toggleArea = async (a: Area) => {
    await supabase.from('areas').update({ active: !a.active }).eq('id', a.id);
    lookups.invalidate();
    load();
  };

  const labels: Record<string, string> = {
    reconfirm_days: 'Flag a listing as "not reconfirmed" after (days)',
    stale_hide_days: 'Hide a listing from students after no reconfirmation for (days)',
    reports_per_hour: 'Max reports per person per hour',
  };

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="card space-y-4 p-5">
        <h2 className="font-semibold">Freshness & limits</h2>
        {Object.keys(labels).map((k) => (
          <div key={k}>
            <label className="label">{labels[k]}</label>
            <div className="flex gap-2">
              <input className="input" type="number" min={1} value={settings[k] ?? ''} onChange={(e) => setSettings((s) => ({ ...s, [k]: Number(e.target.value) }))} />
              <button className="btn btn-secondary" onClick={() => saveSetting(k)}>Save</button>
            </div>
          </div>
        ))}
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      </div>
      <div className="card space-y-3 p-5">
        <h2 className="font-semibold">Areas</h2>
        <div className="flex gap-2">
          <input className="input" placeholder="New area name" value={newArea} onChange={(e) => setNewArea(e.target.value)} />
          <button className="btn btn-primary" onClick={addArea}>Add</button>
        </div>
        <ul className="divide-y divide-stone-100 text-sm">
          {areas.map((a) => (
            <li key={a.id} className="flex items-center justify-between py-2">
              <span className={a.active ? '' : 'text-stone-400 line-through'}>{a.name}</span>
              <button className="text-xs text-brand-800 underline" onClick={() => toggleArea(a)}>{a.active ? 'Hide' : 'Show'}</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
