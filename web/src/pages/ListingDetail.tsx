import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, AvailabilityBadge, FreshnessBadge, Spinner, StatusBadge } from '../components/ui';
import { submitReport, trackContact } from '../lib/api';
import {
  PROVIDER_TYPE_LABELS,
  REPORT_REASON_LABELS,
  TYPE_LABELS,
  formatDate,
  formatPrice,
  internationalNumber,
  listingRef,
  whatsappLink,
} from '../lib/format';
import { errorMessage, photoUrl, supabase } from '../lib/supabase';
import { LISTING_SELECT, type ListingFull, type ReportReason } from '../lib/types';
import { useLookups } from '../lib/useLookups';

export default function ListingDetail() {
  const { id } = useParams();
  const { facilities } = useLookups();
  const [listing, setListing] = useState<ListingFull | null | undefined>(undefined);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [showReport, setShowReport] = useState(false);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('listings')
      .select(LISTING_SELECT)
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setListing((data as unknown as ListingFull) ?? null));
  }, [id]);

  if (listing === undefined) return <Spinner />;
  if (listing === null)
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-bold">Listing not available</h1>
        <p className="mt-2 text-stone-600">
          It may have been filled, paused, or not reconfirmed by the provider recently.
        </p>
        <Link to="/" className="btn btn-primary mt-6">
          Browse other places
        </Link>
      </div>
    );

  const photos = [...listing.photos].sort((a, b) => a.sort_order - b.sort_order);
  const rooms = [...listing.room_types].sort((a, b) => a.sort_order - b.sort_order || a.price_ghs - b.price_ghs);
  const facilityNames = facilities.filter((f) => listing.facilities.some((lf) => lf.facility_id === f.id));
  const provider = listing.provider;
  const isLive = listing.moderation_status === 'published';
  const whatsapp = provider?.whatsapp || provider?.phone;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <Link to="/" className="text-sm font-medium text-brand-800">
        ← Back to search
      </Link>

      {!isLive && (
        <div className="mt-4">
          <Alert kind="warn">
            Preview only — this listing is <StatusBadge status={listing.moderation_status} /> and is not visible to
            students.
          </Alert>
        </div>
      )}

      <div className="mt-4 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <div className="card overflow-hidden">
            <div className="relative aspect-[4/3] bg-stone-200">
              {photos.length ? (
                <img
                  src={photoUrl(photos[photoIndex].storage_path)}
                  alt={`${listing.title} photo ${photoIndex + 1}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-stone-500">No photos</div>
              )}
              {photos.length > 1 && (
                <>
                  <button
                    className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 px-3 py-2 text-lg shadow"
                    onClick={() => setPhotoIndex((i) => (i - 1 + photos.length) % photos.length)}
                    aria-label="Previous photo"
                  >
                    ‹
                  </button>
                  <button
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 px-3 py-2 text-lg shadow"
                    onClick={() => setPhotoIndex((i) => (i + 1) % photos.length)}
                    aria-label="Next photo"
                  >
                    ›
                  </button>
                  <span className="absolute bottom-2 right-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                    {photoIndex + 1} / {photos.length}
                  </span>
                </>
              )}
            </div>
            {photos.length > 1 && (
              <div className="flex gap-2 overflow-x-auto p-2">
                {photos.map((p, i) => (
                  <button key={p.id} onClick={() => setPhotoIndex(i)} className={`shrink-0 overflow-hidden rounded ${i === photoIndex ? 'ring-2 ring-brand-800' : ''}`}>
                    <img src={photoUrl(p.storage_path)} alt="" loading="lazy" className="h-14 w-20 object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6">
            <div className="flex flex-wrap items-center gap-2">
              <AvailabilityBadge availability={listing.availability} />
              <FreshnessBadge lastConfirmed={listing.last_confirmed_at} availability={listing.availability} />
              <span className="badge bg-stone-100 text-stone-600">Ref {listingRef(listing.id)}</span>
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight md:text-3xl">{listing.title}</h1>
            <p className="mt-1 text-stone-600">
              {TYPE_LABELS[listing.accommodation_type]} · {listing.area?.name ?? listing.area_other} ·{' '}
              {listing.location_detail}
            </p>
            {listing.distance_note && (
              <p className="mt-1 text-sm text-stone-500">Distance (provider's estimate): {listing.distance_note}</p>
            )}
          </div>

          <section className="mt-6">
            <h2 className="text-lg font-semibold">Room options & prices</h2>
            <div className="mt-2 overflow-hidden rounded-xl border border-stone-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-stone-50 text-stone-600">
                  <tr>
                    <th className="px-4 py-2 font-medium">Room</th>
                    <th className="px-4 py-2 font-medium">Price per person</th>
                    <th className="hidden px-4 py-2 font-medium sm:table-cell">Beds free</th>
                  </tr>
                </thead>
                <tbody>
                  {rooms.map((r) => (
                    <tr key={r.id} className="border-t border-stone-100">
                      <td className="px-4 py-3">
                        <div className="font-medium">{r.label}</div>
                        <div className="text-xs text-stone-500">{r.occupants} per room</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-brand-900">{formatPrice(r)}</td>
                      <td className="hidden px-4 py-3 sm:table-cell">{r.available_beds ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div className="card p-3">
                <dt className="text-stone-500">Utilities (water, electricity)</dt>
                <dd className="font-medium">
                  {listing.utilities_included === true
                    ? 'Included in the price'
                    : listing.utilities_included === false
                      ? 'Not included — paid separately'
                      : 'Not stated — ask the provider'}
                </dd>
              </div>
              <div className="card p-3">
                <dt className="text-stone-500">Advance payment asked</dt>
                <dd className="font-medium">{listing.advance_note || 'Not stated — ask the provider'}</dd>
              </div>
              {listing.additional_charges && (
                <div className="card p-3 sm:col-span-2">
                  <dt className="text-stone-500">Other compulsory charges</dt>
                  <dd className="font-medium">{listing.additional_charges}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="mt-6">
            <h2 className="text-lg font-semibold">About this place</h2>
            <p className="mt-2 whitespace-pre-line text-stone-700">{listing.description}</p>
          </section>

          {facilityNames.length > 0 && (
            <section className="mt-6">
              <h2 className="text-lg font-semibold">Facilities</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {facilityNames.map((f) => (
                  <li key={f.id} className="badge bg-white px-3 py-1 text-sm text-stone-700 ring-1 ring-stone-200">
                    {f.name}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="card p-5">
            <p className="text-sm text-stone-500">Listed by</p>
            <p className="text-lg font-semibold">{provider?.display_name ?? 'Provider'}</p>
            {provider && (
              <div className="mt-1 flex flex-wrap gap-2 text-xs">
                <span className="badge bg-stone-100 text-stone-700">{PROVIDER_TYPE_LABELS[provider.provider_type]}</span>
                {provider.phone_verified ? (
                  <span className="badge bg-brand-100 text-brand-800">✓ Phone verified by Aframora</span>
                ) : (
                  <span className="badge bg-stone-100 text-stone-500">Phone not yet verified</span>
                )}
                {provider.provider_type === 'agent' && (
                  <span className="badge bg-amber-100 text-amber-800">
                    Agent{provider.agent_licence_no ? ` · licence ${provider.agent_licence_no}` : ' · no licence number given'}
                  </span>
                )}
              </div>
            )}
            <p className="mt-3 text-xs text-stone-500">Last confirmed: {formatDate(listing.last_confirmed_at)}</p>

            {provider && isLive && (
              <div className="mt-4 grid gap-2">
                {whatsapp && (
                  <a
                    href={whatsappLink(whatsapp, listing)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn bg-[#25D366] text-white hover:brightness-95"
                    onClick={() => trackContact(listing.id, 'whatsapp')}
                  >
                    Chat on WhatsApp
                  </a>
                )}
                <a
                  href={`tel:+${internationalNumber(provider.phone)}`}
                  className="btn btn-secondary"
                  onClick={() => trackContact(listing.id, 'phone')}
                >
                  Call {provider.phone}
                </a>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Stay safe</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Aframora never asks for money. Anyone claiming to collect fees for Aframora is a scammer.</li>
              <li>Visit and inspect the room before paying anything.</li>
              <li>Do not pay "booking", "protocol" or "viewing" fees to strangers.</li>
              <li>Get a written receipt that names the hostel and the payment period.</li>
            </ul>
            <Link to="/safety" className="mt-2 inline-block font-medium underline">
              More safety tips & your rights
            </Link>
          </div>

          {isLive && (
            <div className="card p-4">
              {showReport ? (
                <ReportForm listingId={listing.id} onDone={() => setShowReport(false)} />
              ) : (
                <button className="w-full text-sm font-medium text-red-700 underline" onClick={() => setShowReport(true)}>
                  Report this listing
                </button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function ReportForm({ listingId, onDone }: { listingId: string; onDone: () => void }) {
  const [reason, setReason] = useState<ReportReason>('not_available');
  const [details, setDetails] = useState('');
  const [contact, setContact] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setState('sending');
    setError(null);
    try {
      await submitReport({ listing_id: listingId, reason, details: details || undefined, contact: contact || undefined });
      setState('sent');
    } catch (err) {
      setError(errorMessage(err));
      setState('idle');
    }
  };

  if (state === 'sent')
    return (
      <div className="space-y-3">
        <Alert kind="success">Thank you. Our team will review this listing.</Alert>
        <button className="btn btn-secondary btn-sm" onClick={onDone}>
          Close
        </button>
      </div>
    );

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="font-semibold">Report this listing</p>
      <select className="input" value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}>
        {Object.entries(REPORT_REASON_LABELS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <textarea
        className="input"
        rows={3}
        maxLength={1000}
        placeholder="What happened? (optional)"
        value={details}
        onChange={(e) => setDetails(e.target.value)}
      />
      <input
        className="input"
        maxLength={120}
        placeholder="Your phone or email, if we may contact you (optional)"
        value={contact}
        onChange={(e) => setContact(e.target.value)}
      />
      {error && <Alert kind="error">{error}</Alert>}
      <div className="flex gap-2">
        <button className="btn btn-danger btn-sm" disabled={state === 'sending'}>
          {state === 'sending' ? 'Sending…' : 'Send report'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
