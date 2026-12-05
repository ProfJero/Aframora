import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, EmptyState, FreshnessBadge, PageTitle, Spinner, StatusBadge, toast } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import {
  AVAILABILITY_LABELS,
  PROVIDER_TYPE_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  cheapestRoom,
  formatDate,
  formatPrice,
  listingRef,
} from '../../lib/format';
import { errorMessage, photoUrl, supabase } from '../../lib/supabase';
import { LISTING_SELECT, type Availability, type ListingFull, type ModerationStatus } from '../../lib/types';
import ProfileForm from './ProfileForm';

export default function ProviderDashboard() {
  const { provider, session } = useAuth();
  const [editingProfile, setEditingProfile] = useState(false);
  const [listings, setListings] = useState<ListingFull[] | null>(null);
  const [stats, setStats] = useState<Record<string, { views: number; contacts: number }>>({});
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    const { data, error } = await supabase
      .from('listings')
      .select(LISTING_SELECT)
      .eq('provider_id', session.user.id)
      .order('updated_at', { ascending: false });
    if (error) setMessage({ kind: 'error', text: errorMessage(error) });
    setListings((data as unknown as ListingFull[]) ?? []);
    const { data: st } = await supabase.rpc('my_listing_stats', { p_days: 30 });
    const out: Record<string, { views: number; contacts: number }> = {};
    ((st ?? []) as { listing_id: string; views: number; contacts: number }[]).forEach(
      (r) => (out[r.listing_id] = { views: Number(r.views), contacts: Number(r.contacts) }),
    );
    setStats(out);
  }, [session]);

  useEffect(() => {
    if (provider) load();
  }, [provider, load]);

  const counts = useMemo(() => {
    const out: Partial<Record<ModerationStatus, number>> = {};
    listings?.forEach((l) => (out[l.moderation_status] = (out[l.moderation_status] ?? 0) + 1));
    return out;
  }, [listings]);

  const act = async (fn: () => PromiseLike<{ error: unknown }>, success: string) => {
    setMessage(null);
    const { error } = await fn();
    if (error) setMessage({ kind: 'error', text: errorMessage(error) });
    else toast(success);
    await load();
  };

  if (!provider || editingProfile) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <PageTitle
          title={provider ? 'Edit provider profile' : 'Set up your provider profile'}
          subtitle="Basic listings are free at launch. No listing fee, subscription or commission."
        />
        <ProfileForm existing={provider} onSaved={() => setEditingProfile(false)} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <PageTitle
        title="My listings"
        subtitle={
          <>
            {provider.display_name} · {PROVIDER_TYPE_LABELS[provider.provider_type]} · {provider.phone}{' '}
            {provider.phone_verified ? '· ✓ phone verified' : '· phone not yet verified'}{' '}
            <button className="ml-1 text-brand-800 underline" onClick={() => setEditingProfile(true)}>
              Edit profile
            </button>
          </>
        }
        actions={
          <Link to="/provider/listings/new" className="btn btn-primary" aria-disabled={provider.status !== 'active'}>
            + Add a listing
          </Link>
        }
      />

      {provider.status === 'suspended' && (
        <div className="mb-4">
          <Alert kind="error">Your provider account is suspended. Contact the Aframora team.</Alert>
        </div>
      )}
      <div className="mb-4">
        <Alert kind="info">
          Basic listings are free. Keep yours visible by tapping <strong>Still available</strong> at least every 14 days —
          listings that aren't reconfirmed are flagged, then hidden from students.
        </Alert>
      </div>
      {message && (
        <div className="mb-4">
          <Alert kind={message.kind}>{message.text}</Alert>
        </div>
      )}

      {listings && listings.length > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Live listings" value={counts.published ?? 0} />
          <StatCard label="Waiting for review" value={counts.pending_review ?? 0} />
          <StatCard label="Views (30 days)" value={Object.values(stats).reduce((a, b) => a + b.views, 0)} />
          <StatCard label="Contacts (30 days)" value={Object.values(stats).reduce((a, b) => a + b.contacts, 0)} hint="WhatsApp + call taps" />
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        {(Object.keys(STATUS_LABELS) as ModerationStatus[])
          .filter((s) => counts[s])
          .map((s) => (
            <span key={s} className="rounded-full border border-stone-200 bg-white px-2.5 py-1">
              {STATUS_LABELS[s]}: <strong>{counts[s]}</strong>
            </span>
          ))}
      </div>

      {!listings && <Spinner />}
      {listings?.length === 0 && (
        <EmptyState
          title="You have no listings yet"
          action={<Link to="/provider/listings/new" className="btn btn-primary">Add your first listing</Link>}
        >
          It takes about 5 minutes. Have photos of the building, rooms and washroom ready.
        </EmptyState>
      )}

      <div className="space-y-4">
        {listings?.map((l) => {
          const cover = [...l.photos].sort((a, b) => a.sort_order - b.sort_order)[0];
          const cheapest = cheapestRoom(l);
          const live = l.moderation_status === 'published' || l.moderation_status === 'paused';
          return (
            <div key={l.id} className="card flex flex-col gap-4 p-4 sm:flex-row">
              <div className="h-28 w-full shrink-0 overflow-hidden rounded-lg bg-stone-200 sm:w-40">
                {cover && <img src={photoUrl(cover, 400)} alt="" className="h-full w-full object-cover" />}
              </div>
              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={l.moderation_status} />
                  {l.moderation_status === 'published' && (
                    <FreshnessBadge lastConfirmed={l.last_confirmed_at} availability={l.availability} />
                  )}
                  <span className="text-xs text-stone-500">Ref {listingRef(l.id)}</span>
                </div>
                <h3 className="font-semibold">{l.title}</h3>
                <p className="text-sm text-stone-600">
                  {TYPE_LABELS[l.accommodation_type]} · {l.area?.name ?? l.area_other}
                  {cheapest && <> · from {formatPrice(cheapest)}</>} · {AVAILABILITY_LABELS[l.availability]}
                </p>
                <p className="text-xs text-stone-500">
                  Last confirmed {formatDate(l.last_confirmed_at)} · {stats[l.id]?.views ?? 0} views ·{' '}
                  {stats[l.id]?.contacts ?? 0} contacts (30 days) · {l.photos.length} photo{l.photos.length === 1 ? '' : 's'}
                </p>
                {l.moderation_note && ['changes_requested', 'rejected', 'suspended', 'removed'].includes(l.moderation_status) && (
                  <Alert kind="warn">
                    <strong>Note from Aframora:</strong> {l.moderation_note}
                  </Alert>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {!['suspended', 'removed'].includes(l.moderation_status) && (
                    <Link to={`/provider/listings/${l.id}`} className="btn btn-secondary btn-sm">Edit</Link>
                  )}
                  {['draft', 'changes_requested', 'rejected'].includes(l.moderation_status) && (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        act(
                          () => supabase.from('listings').update({ moderation_status: 'pending_review' }).eq('id', l.id),
                          'Submitted for review.',
                        )
                      }
                      disabled={!l.room_types.length || !l.photos.length}
                      title={!l.room_types.length || !l.photos.length ? 'Add at least one room option and one photo first' : ''}
                    >
                      Submit for review
                    </button>
                  )}
                  {live && <ConfirmButtons listingId={l.id} current={l.availability} onDone={act} />}
                  {l.moderation_status === 'published' && (
                    <button className="btn btn-secondary btn-sm" onClick={() => act(() => supabase.from('listings').update({ moderation_status: 'paused' }).eq('id', l.id), 'Listing paused — hidden from students.')}>
                      Pause
                    </button>
                  )}
                  {l.moderation_status === 'paused' && (
                    <button className="btn btn-secondary btn-sm" onClick={() => act(() => supabase.from('listings').update({ moderation_status: 'published' }).eq('id', l.id), 'Listing is live again.')}>
                      Resume
                    </button>
                  )}
                  {l.moderation_status === 'published' && (
                    <Link to={`/listing/${l.id}`} className="btn btn-secondary btn-sm">View public page</Link>
                  )}
                  {['draft', 'rejected'].includes(l.moderation_status) && (
                    <button
                      className="btn btn-sm text-red-700 hover:bg-red-50"
                      onClick={() => {
                        if (confirm('Delete this listing permanently?'))
                          act(() => supabase.from('listings').delete().eq('id', l.id), 'Listing deleted.');
                      }}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ConfirmButtons({
  listingId,
  current,
  onDone,
}: {
  listingId: string;
  current: Availability;
  onDone: (fn: () => PromiseLike<{ error: unknown }>, success: string) => Promise<void>;
}) {
  const [value, setValue] = useState<Exclude<Availability, 'awaiting_confirmation'>>(
    current === 'awaiting_confirmation' ? 'available' : current,
  );
  return (
    <span className="inline-flex overflow-hidden rounded-lg border border-brand-800">
      <select
        className="bg-white px-2 text-xs"
        value={value}
        onChange={(e) => setValue(e.target.value as typeof value)}
        aria-label="Availability"
      >
        <option value="available">Available</option>
        <option value="limited">Few spaces left</option>
        <option value="occupied">Full</option>
      </select>
      <button
        className="bg-brand-800 px-3 py-1.5 text-xs font-semibold text-white"
        onClick={() =>
          onDone(
            () => supabase.rpc('confirm_availability', { p_listing: listingId, p_availability: value }),
            'Thanks — availability confirmed.',
          )
        }
      >
        Still {value === 'occupied' ? 'full' : 'available'} ✓
      </button>
    </span>
  );
}

function StatCard({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-stone-900">{value.toLocaleString()}</p>
      {hint && <p className="text-xs text-stone-500">{hint}</p>}
    </div>
  );
}
