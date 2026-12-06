import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, AvailabilityBadge, FreshnessBadge, Spinner, StatusBadge, toast } from '../components/ui';
import { submitReport, trackContact, trackEvent } from '../lib/api';
import {
  PHOTO_CATEGORY_LABELS,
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
import { LISTING_SELECT, type ListingFull, type ListingPhoto, type PhotoCategory, type ReportReason } from '../lib/types';
import { useLookups } from '../lib/useLookups';

type GalleryFilter = 'all' | PhotoCategory | `room:${string}`;

export default function ListingDetail() {
  const { id } = useParams();
  const { facilities } = useLookups();
  const [listing, setListing] = useState<ListingFull | null | undefined>(undefined);
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [showReport, setShowReport] = useState(false);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('listings')
      .select(LISTING_SELECT)
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        const l = (data as unknown as ListingFull) ?? null;
        setListing(l);
        if (l?.moderation_status === 'published') trackEvent('listing_view', { listing_id: l.id, area_id: l.area_id ?? undefined });
        if (l) document.title = `${l.title} · Aframora`;
      });
    return () => {
      document.title = 'Aframora · Student accommodation';
    };
  }, [id]);

  const photos = useMemo(
    () => (listing ? [...listing.photos].sort((a, b) => a.sort_order - b.sort_order) : []),
    [listing],
  );
  const shown = useMemo(() => {
    if (filter === 'all') return photos;
    if (filter.startsWith('room:')) return photos.filter((p) => p.room_type_id === filter.slice(5));
    return photos.filter((p) => p.category === filter);
  }, [photos, filter]);
  const categories = useMemo(
    () => (Object.keys(PHOTO_CATEGORY_LABELS) as PhotoCategory[]).filter((c) => photos.some((p) => p.category === c)),
    [photos],
  );

  // Keyboard navigation in the lightbox
  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      if (e.key === 'ArrowRight') setLightbox((i) => (i === null ? i : (i + 1) % shown.length));
      if (e.key === 'ArrowLeft') setLightbox((i) => (i === null ? i : (i - 1 + shown.length) % shown.length));
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [lightbox, shown.length]);

  if (listing === undefined) return <Spinner />;
  if (listing === null)
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-bold">Listing not available</h1>
        <p className="mt-2 text-stone-600">It may have been filled, paused, or not reconfirmed by the provider recently.</p>
        <Link to="/" className="btn btn-primary mt-6">
          Browse other places
        </Link>
      </div>
    );

  const rooms = [...listing.room_types].sort((a, b) => a.sort_order - b.sort_order || a.price_ghs - b.price_ghs);
  const facilityNames = facilities.filter((f) => listing.facilities.some((lf) => lf.facility_id === f.id));
  const provider = listing.provider;
  const isLive = listing.moderation_status === 'published';
  const whatsapp = provider?.whatsapp || provider?.phone;
  const roomPhotoCount = (roomId?: string) => photos.filter((p) => p.room_type_id === roomId).length;

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: listing.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast('Link copied');
      }
    } catch {
      /* cancelled */
    }
  };

  const showRoomPhotos = (roomId: string) => {
    setFilter(`room:${roomId}`);
    document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth' });
  };

  const contactButtons = provider && isLive && listing.is_demo ? (
    <>
      <span className="btn flex-1 cursor-not-allowed bg-stone-200 text-stone-500" title="Sample listing: contact details are not real">
        WhatsApp
      </span>
      <span className="btn btn-secondary flex-1 cursor-not-allowed opacity-60" title="Sample listing: contact details are not real">
        Call
      </span>
    </>
  ) : provider && isLive && (
    <>
      {whatsapp && (
        <a
          href={whatsappLink(whatsapp, listing)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn flex-1 bg-[#25D366] text-white hover:brightness-95"
          onClick={() => trackContact(listing.id, 'whatsapp')}
        >
          WhatsApp
        </a>
      )}
      <a
        href={`tel:+${internationalNumber(provider.phone)}`}
        className="btn btn-secondary flex-1"
        onClick={() => trackContact(listing.id, 'phone')}
      >
        Call
      </a>
    </>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-4 lg:pb-8">
      <div className="flex items-center justify-between">
        <Link to="/" className="text-sm font-medium text-brand-800">
          ← Back to search
        </Link>
        <button onClick={share} className="btn btn-secondary btn-sm">
          Share
        </button>
      </div>

      {listing.is_demo && (
        <div className="mt-4">
          <Alert kind="info">
            <strong>Sample listing.</strong> This place was added so you can try Aframora. The name, prices and contact
            details are examples, not a real hostel.
          </Alert>
        </div>
      )}

      {!isLive && (
        <div className="mt-4">
          <Alert kind="warn">
            Preview only — this listing is <StatusBadge status={listing.moderation_status} /> and is not visible to students.
          </Alert>
        </div>
      )}

      {/* Gallery */}
      <section id="gallery" className="mt-4 scroll-mt-20">
        {photos.length === 0 ? (
          <div className="flex aspect-[16/9] items-center justify-center rounded-2xl bg-stone-200 text-stone-500">No photos yet</div>
        ) : (
          <>
            <div className="grid h-64 gap-2 overflow-hidden rounded-2xl sm:h-96 sm:grid-cols-4 sm:grid-rows-2">
              {shown.slice(0, 5).map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => setLightbox(i)}
                  className={`relative overflow-hidden bg-stone-200 ${i === 0 ? 'sm:col-span-2 sm:row-span-2' : 'hidden sm:block'}`}
                >
                  <img
                    src={photoUrl(p, i === 0 ? 1200 : 600)}
                    alt={p.caption ?? PHOTO_CATEGORY_LABELS[p.category]}
                    className="h-full w-full object-cover transition hover:scale-[1.02]"
                    loading={i === 0 ? 'eager' : 'lazy'}
                  />
                  {i === 4 && shown.length > 5 && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-lg font-semibold text-white">
                      +{shown.length - 5} more
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              <FilterChip on={filter === 'all'} onClick={() => setFilter('all')}>
                All photos · {photos.length}
              </FilterChip>
              {categories.map((c) => (
                <FilterChip key={c} on={filter === c} onClick={() => setFilter(c)}>
                  {PHOTO_CATEGORY_LABELS[c]} · {photos.filter((p) => p.category === c).length}
                </FilterChip>
              ))}
              {rooms
                .filter((r) => r.id && roomPhotoCount(r.id))
                .map((r) => (
                  <FilterChip key={r.id} on={filter === `room:${r.id}`} onClick={() => setFilter(`room:${r.id}`)}>
                    {r.label} · {roomPhotoCount(r.id)}
                  </FilterChip>
                ))}
              <button onClick={() => setLightbox(0)} className="ml-auto shrink-0 text-sm font-medium text-brand-800 underline sm:hidden">
                View {shown.length}
              </button>
            </div>
          </>
        )}
      </section>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <AvailabilityBadge availability={listing.availability} />
            <FreshnessBadge lastConfirmed={listing.last_confirmed_at} availability={listing.availability} />
            <span className="badge bg-stone-100 text-stone-600">Ref {listingRef(listing.id)}</span>
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight md:text-3xl">{listing.title}</h1>
          <p className="mt-1 text-stone-600">
            {TYPE_LABELS[listing.accommodation_type]} · {listing.area?.name ?? listing.area_other} · {listing.location_detail}
          </p>
          {listing.distance_note && <p className="mt-1 text-sm text-stone-500">📍 {listing.distance_note} (provider's estimate)</p>}

          <section className="mt-6">
            <h2 className="text-lg font-semibold">Room options & prices</h2>
            <p className="text-sm text-stone-500">Prices are per person.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {rooms.map((r) => (
                <div key={r.id} className="card flex flex-col gap-1 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{r.label}</p>
                      <p className="text-xs text-stone-500">
                        {r.occupants} {r.occupants === 1 ? 'person' : 'people'} per room
                        {r.available_beds !== null && ` · ${r.available_beds} bed${r.available_beds === 1 ? '' : 's'} free`}
                      </p>
                    </div>
                  </div>
                  <p className="mt-1 text-lg font-bold text-brand-900">{formatPrice(r)}</p>
                  {r.id && roomPhotoCount(r.id) > 0 && (
                    <button className="mt-1 self-start text-sm font-medium text-brand-800 underline" onClick={() => showRoomPhotos(r.id!)}>
                      See {roomPhotoCount(r.id)} photo{roomPhotoCount(r.id) === 1 ? '' : 's'} of this room
                    </button>
                  )}
                </div>
              ))}
            </div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div className="rounded-xl bg-stone-100 p-3">
                <dt className="text-stone-500">Utilities (water, electricity)</dt>
                <dd className="font-medium">
                  {listing.utilities_included === true
                    ? 'Included in the price'
                    : listing.utilities_included === false
                      ? 'Not included — paid separately'
                      : 'Not stated — ask the provider'}
                </dd>
              </div>
              <div className="rounded-xl bg-stone-100 p-3">
                <dt className="text-stone-500">Advance payment asked</dt>
                <dd className="font-medium">{listing.advance_note || 'Not stated — ask the provider'}</dd>
              </div>
              {listing.additional_charges && (
                <div className="rounded-xl bg-stone-100 p-3 sm:col-span-2">
                  <dt className="text-stone-500">Other compulsory charges</dt>
                  <dd className="font-medium">{listing.additional_charges}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="mt-8">
            <h2 className="text-lg font-semibold">About this place</h2>
            <p className="mt-2 whitespace-pre-line leading-relaxed text-stone-700">{listing.description}</p>
          </section>

          {facilityNames.length > 0 && (
            <section className="mt-8">
              <h2 className="text-lg font-semibold">Facilities</h2>
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {facilityNames.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 text-sm text-stone-700">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-xs text-brand-800">✓</span>
                    {f.name}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="card p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-100 text-lg font-bold text-brand-900">
                {(provider?.display_name ?? 'P').slice(0, 1).toUpperCase()}
              </div>
              <div>
                <p className="text-xs text-stone-500">Listed by</p>
                <p className="font-semibold">{provider?.display_name ?? 'Provider'}</p>
              </div>
            </div>
            {provider && (
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="badge bg-stone-100 text-stone-700">{PROVIDER_TYPE_LABELS[provider.provider_type]}</span>
                {provider.phone_verified ? (
                  <span className="badge bg-sky-100 text-sky-800">✓ Phone verified by Aframora</span>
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
            <p className="mt-3 text-xs text-stone-500">Availability last confirmed {formatDate(listing.last_confirmed_at)}</p>
            {provider && isLive && (
              <>
                <div className="mt-4 hidden gap-2 lg:flex">{contactButtons}</div>
                <p className="mt-2 hidden text-xs text-stone-500 lg:block">
                  Mention ref {listingRef(listing.id)} when you get in touch.
                </p>
              </>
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

      {/* Mobile contact bar */}
      {provider && isLive && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 p-3 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center gap-2">
            <div className="mr-1 min-w-0">
              <p className="truncate text-xs text-stone-500">{rooms.length > 1 ? 'From' : 'Price'}</p>
              <p className="truncate text-sm font-bold text-brand-900">{rooms[0] ? formatPrice([...rooms].sort((a, b) => a.price_ghs - b.price_ghs)[0]) : ''}</p>
            </div>
            <div className="flex flex-1 gap-2">{contactButtons}</div>
          </div>
        </div>
      )}

      {lightbox !== null && shown[lightbox] && (
        <Lightbox photos={shown} index={lightbox} onIndex={setLightbox} onClose={() => setLightbox(null)} />
      )}
    </div>
  );
}

function FilterChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium ${on ? 'border-brand-800 bg-brand-800 text-white' : 'border-stone-300 bg-white text-stone-700'}`}
    >
      {children}
    </button>
  );
}

function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
}: {
  photos: ListingPhoto[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const [touchX, setTouchX] = useState<number | null>(null);
  const p = photos[index];
  const go = (d: number) => onIndex((index + d + photos.length) % photos.length);
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
      role="dialog"
      aria-modal="true"
      onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        setTouchX(null);
      }}
    >
      <div className="flex items-center justify-between p-3 text-sm">
        <span>
          {index + 1} / {photos.length} · {p.caption ?? PHOTO_CATEGORY_LABELS[p.category]}
        </span>
        <button onClick={onClose} className="rounded-full bg-white/10 px-3 py-1.5" aria-label="Close">
          ✕
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        <img src={photoUrl(p, 1600)} alt="" className="max-h-full max-w-full object-contain" />
        {photos.length > 1 && (
          <>
            <button onClick={() => go(-1)} className="absolute left-2 rounded-full bg-white/15 px-4 py-3 text-2xl" aria-label="Previous">
              ‹
            </button>
            <button onClick={() => go(1)} className="absolute right-2 rounded-full bg-white/15 px-4 py-3 text-2xl" aria-label="Next">
              ›
            </button>
          </>
        )}
      </div>
      <div className="flex gap-2 overflow-x-auto p-3">
        {photos.map((ph, i) => (
          <button key={ph.id} onClick={() => onIndex(i)} className={`shrink-0 overflow-hidden rounded ${i === index ? 'ring-2 ring-accent' : 'opacity-60'}`}>
            <img src={photoUrl(ph, 160)} alt="" className="h-12 w-16 object-cover" loading="lazy" />
          </button>
        ))}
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
