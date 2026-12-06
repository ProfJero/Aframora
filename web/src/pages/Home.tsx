import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ListingCard from '../components/ListingCard';
import { Alert, CardSkeleton, EmptyState } from '../components/ui';
import { trackEvent } from '../lib/api';
import { PERIOD_OPTIONS, TYPE_LABELS } from '../lib/format';
import { errorMessage, supabase } from '../lib/supabase';
import { LISTING_SELECT, type AccommodationType, type ListingFull, type PaymentPeriod } from '../lib/types';
import { useLookups } from '../lib/useLookups';

type Sort = 'newest' | 'price_asc' | 'price_desc' | 'fresh';

const BUDGETS: [string, string, string][] = [
  ['Under GH₵3,000', '', '3000'],
  ['GH₵3,000 – 5,000', '3000', '5000'],
  ['GH₵5,000 – 8,000', '5000', '8000'],
  ['Above GH₵8,000', '8000', ''],
];

export default function Home() {
  const [params, setParams] = useSearchParams();
  const { areas, facilities } = useLookups();
  const [listings, setListings] = useState<ListingFull[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reconfirmDays, setReconfirmDays] = useState(14);
  const [showFilters, setShowFilters] = useState(false);
  const [q, setQ] = useState(params.get('q') ?? '');
  const resultsRef = useRef<HTMLDivElement>(null);

  const type = (params.get('type') ?? '') as AccommodationType | '';
  const area = params.get('area') ?? '';
  const min = params.get('min') ?? '';
  const max = params.get('max') ?? '';
  const period = (params.get('period') ?? '') as PaymentPeriod | '';
  const facs = (params.get('fac') ?? '').split(',').filter(Boolean).map(Number);
  const sort = (params.get('sort') ?? 'fresh') as Sort;
  const includeFull = params.get('full') === '1';
  const text = params.get('q') ?? '';

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };
  const set = (key: string, value: string) => update({ [key]: value });

  useEffect(() => {
    // The database only returns approved, recently confirmed listings to the public.
    Promise.all([
      supabase.from('listings').select(LISTING_SELECT).eq('moderation_status', 'published').limit(500),
      supabase.from('app_settings').select('value').eq('key', 'reconfirm_days').maybeSingle(),
    ]).then(([res, settings]) => {
      if (res.error) setError(errorMessage(res.error));
      else setListings(res.data as unknown as ListingFull[]);
      if (settings.data) setReconfirmDays(Number(settings.data.value));
    });
  }, []);

  // Count searches (anonymous) once the filters settle.
  useEffect(() => {
    if (![...params.keys()].length) return;
    const t = setTimeout(() => trackEvent('search', area ? { area_id: Number(area) } : {}), 1200);
    return () => clearTimeout(t);
  }, [params, area]);

  const results = useMemo(() => {
    if (!listings) return [];
    const minN = min ? Number(min) : null;
    const maxN = max ? Number(max) : null;
    const needle = text.trim().toLowerCase();
    const filtered = listings.filter((l) => {
      if (type && l.accommodation_type !== type) return false;
      if (area && String(l.area_id) !== area) return false;
      if (!includeFull && l.availability === 'occupied') return false;
      if (needle) {
        const hay = `${l.title} ${l.description} ${l.location_detail} ${l.area?.name ?? l.area_other ?? ''} ${l.provider?.display_name ?? ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (facs.length) {
        const has = new Set(l.facilities.map((f) => f.facility_id));
        if (!facs.every((f) => has.has(f))) return false;
      }
      // Price and period filters must match the same room option.
      if (period || minN !== null || maxN !== null) {
        const ok = l.room_types.some(
          (rt) =>
            (!period || rt.payment_period === period) &&
            (minN === null || Number(rt.price_ghs) >= minN) &&
            (maxN === null || Number(rt.price_ghs) <= maxN),
        );
        if (!ok) return false;
      }
      return true;
    });
    const minPrice = (l: ListingFull) => Math.min(...l.room_types.map((r) => Number(r.price_ghs)), Infinity);
    return filtered.sort((a, b) => {
      if (sort === 'price_asc') return minPrice(a) - minPrice(b);
      if (sort === 'price_desc') return minPrice(b) - minPrice(a);
      if (sort === 'newest') return (b.published_at ?? '').localeCompare(a.published_at ?? '');
      return b.last_confirmed_at.localeCompare(a.last_confirmed_at);
    });
  }, [listings, type, area, min, max, period, facs.join(','), sort, includeFull, text]);

  const areaCounts = useMemo(() => {
    const m = new Map<number, number>();
    listings?.forEach((l) => l.area_id && m.set(l.area_id, (m.get(l.area_id) ?? 0) + 1));
    return m;
  }, [listings]);

  const popularAreas = useMemo(
    () =>
      [...areas]
        .sort((a, b) => (areaCounts.get(b.id) ?? 0) - (areaCounts.get(a.id) ?? 0) || a.sort_order - b.sort_order)
        .slice(0, 8),
    [areas, areaCounts],
  );

  const activeFilterCount =
    [min || max ? '1' : '', period, includeFull ? '1' : ''].filter(Boolean).length + facs.length;
  const anyFilter = activeFilterCount + [type, area, text].filter(Boolean).length > 0;

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    set('q', q.trim());
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-brand-900 text-white">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-700/40 blur-3xl"
          aria-hidden
        />
        <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-8 md:pb-16 md:pt-14">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-brand-100">
            <span className="h-2 w-2 rounded-full bg-accent" /> Now live around the University of Cape Coast
          </span>
          <h1 className="mt-4 max-w-3xl text-3xl font-extrabold leading-tight tracking-tight md:text-5xl">
            Find your next student home — <span className="text-accent">checked, priced clearly, still available.</span>
          </h1>
          <p className="mt-4 max-w-xl text-brand-100 md:text-lg">
            Every listing is reviewed before it goes live and shows the price per bed and period. Contact landlords
            directly. Free for students.
          </p>

          <form onSubmit={submitSearch} className="mt-6 rounded-2xl bg-white p-2 text-stone-900 shadow-xl">
            <div className="grid gap-2 md:grid-cols-[1.4fr_1fr_1fr_auto]">
              <label className="relative">
                <span className="sr-only">Search</span>
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400">⌕</span>
                <input
                  className="input border-0 bg-stone-50 pl-8"
                  placeholder="Hostel name, landmark…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
              <select className="input border-0 bg-stone-50" value={area} onChange={(e) => set('area', e.target.value)} aria-label="Area">
                <option value="">Any area</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <select className="input border-0 bg-stone-50" value={type} onChange={(e) => set('type', e.target.value)} aria-label="Type">
                <option value="">Any type</option>
                {Object.entries(TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <button className="btn btn-primary py-3">Search</button>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap gap-2">
            {popularAreas.map((a) => (
              <button
                key={a.id}
                onClick={() => set('area', area === String(a.id) ? '' : String(a.id))}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  area === String(a.id) ? 'bg-accent text-brand-900' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {a.name}
                {areaCounts.get(a.id) ? ` · ${areaCounts.get(a.id)}` : ''}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section className="border-b border-stone-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-4 px-4 py-5 text-sm sm:grid-cols-3">
          {[
            ['✓', 'Reviewed listings', 'Our team checks every listing before students see it.'],
            ['⏱', 'Fresh availability', 'Landlords reconfirm regularly, or the listing is hidden.'],
            ['₵', 'Clear prices', 'Price per bed, the period it covers, and extra charges.'],
          ].map(([icon, title, body]) => (
            <div key={title} className="flex gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 font-bold text-brand-800">
                {icon}
              </span>
              <div>
                <p className="font-semibold text-stone-900">{title}</p>
                <p className="text-stone-600">{body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div ref={resultsRef} className="mx-auto max-w-6xl scroll-mt-20 px-4">
        <div className="sticky top-[57px] z-20 -mx-4 mt-4 flex items-center gap-2 overflow-x-auto bg-stone-50/95 px-4 py-3 backdrop-blur [scrollbar-width:none]">
          <button
            className={`btn btn-sm shrink-0 ${activeFilterCount ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setShowFilters((s) => !s)}
            aria-expanded={showFilters}
          >
            ⚙ Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
          </button>
          {BUDGETS.map(([label, lo, hi]) => {
            const on = min === lo && max === hi;
            return (
              <button
                key={label}
                onClick={() => update(on ? { min: '', max: '' } : { min: lo, max: hi })}
                className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium ${on ? 'border-brand-800 bg-brand-800 text-white' : 'border-stone-300 bg-white text-stone-700 hover:border-stone-400'}`}
              >
                {label}
              </button>
            );
          })}
          <div className="ml-auto shrink-0">
            <select className="input w-auto py-2" value={sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sort">
              <option value="fresh">Recently confirmed</option>
              <option value="newest">Newest</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
          </div>
        </div>

        {showFilters && (
          <div className="card mt-3 grid gap-4 p-4 md:grid-cols-4">
            <div>
              <label className="label">Min price (GH₵)</label>
              <input className="input" inputMode="numeric" value={min} onChange={(e) => set('min', e.target.value.replace(/\D/g, ''))} />
            </div>
            <div>
              <label className="label">Max price (GH₵)</label>
              <input className="input" inputMode="numeric" value={max} onChange={(e) => set('max', e.target.value.replace(/\D/g, ''))} />
            </div>
            <div>
              <label className="label">Payment period</label>
              <select className="input" value={period} onChange={(e) => set('period', e.target.value)}>
                <option value="">Any period</option>
                {Object.entries(PERIOD_OPTIONS)
                  .filter(([k]) => k !== 'other')
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={includeFull} onChange={(e) => set('full', e.target.checked ? '1' : '')} />
                Include full / occupied
              </label>
            </div>
            <div className="md:col-span-4">
              <span className="label">Must have</span>
              <div className="flex flex-wrap gap-2">
                {facilities.map((f) => {
                  const on = facs.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => set('fac', (on ? facs.filter((x) => x !== f.id) : [...facs, f.id]).join(','))}
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${on ? 'border-brand-800 bg-brand-800 text-white' : 'border-stone-300 bg-white text-stone-700'}`}
                    >
                      {f.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="my-4 flex items-center justify-between text-sm text-stone-600">
          <span>{listings ? `${results.length} place${results.length === 1 ? '' : 's'} found` : 'Loading places…'}</span>
          {anyFilter && (
            <button
              className="font-medium text-brand-800 underline"
              onClick={() => {
                setQ('');
                setParams({}, { replace: true });
              }}
            >
              Clear all
            </button>
          )}
        </div>

        {error && <Alert kind="error">{error}</Alert>}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {!listings && !error && Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} />)}
          {results.map((l) => (
            <ListingCard key={l.id} listing={l} reconfirmDays={reconfirmDays} />
          ))}
        </div>
        {listings && results.length === 0 && (
          <EmptyState
            title={listings.length ? 'No places match your search' : 'Listings are on the way'}
            action={
              listings.length ? (
                <button className="btn btn-secondary" onClick={() => setParams({}, { replace: true })}>
                  Clear filters
                </button>
              ) : (
                <Link to="/advertise" className="btn btn-primary">
                  Own a hostel or room? List it free
                </Link>
              )
            }
          >
            {listings.length
              ? 'Try another area, a wider budget or fewer filters.'
              : 'Aframora is new and landlords are adding their places now. Check back soon.'}
          </EmptyState>
        )}

        {/* Provider call-to-action */}
        <section className="mt-12 overflow-hidden rounded-2xl bg-stone-900 text-white md:flex md:items-center md:justify-between">
          <div className="p-6 md:p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">For landlords & hostel managers</p>
            <h2 className="mt-2 text-2xl font-bold">List your rooms for free</h2>
            <p className="mt-2 max-w-lg text-stone-300">
              Reach students looking right now. Add photos of the building and each room type, set your prices, and
              students contact you directly on WhatsApp.
            </p>
          </div>
          <div className="px-6 pb-6 md:p-8">
            <Link to="/advertise" className="btn bg-accent text-brand-900 hover:brightness-95">
              Start listing →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
