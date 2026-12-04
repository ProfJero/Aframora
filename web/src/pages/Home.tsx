import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ListingCard from '../components/ListingCard';
import { Alert, Spinner } from '../components/ui';
import { PERIOD_OPTIONS, TYPE_LABELS } from '../lib/format';
import { errorMessage, supabase } from '../lib/supabase';
import { LISTING_SELECT, type AccommodationType, type ListingFull, type PaymentPeriod } from '../lib/types';
import { useLookups } from '../lib/useLookups';

type Sort = 'newest' | 'price_asc' | 'price_desc' | 'fresh';

export default function Home() {
  const [params, setParams] = useSearchParams();
  const { areas, facilities } = useLookups();
  const [listings, setListings] = useState<ListingFull[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reconfirmDays, setReconfirmDays] = useState(14);
  const [showFilters, setShowFilters] = useState(false);

  const type = (params.get('type') ?? '') as AccommodationType | '';
  const area = params.get('area') ?? '';
  const min = params.get('min') ?? '';
  const max = params.get('max') ?? '';
  const period = (params.get('period') ?? '') as PaymentPeriod | '';
  const facs = (params.get('fac') ?? '').split(',').filter(Boolean).map(Number);
  const sort = (params.get('sort') ?? 'fresh') as Sort;
  const includeFull = params.get('full') === '1';

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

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

  const results = useMemo(() => {
    if (!listings) return [];
    const minN = min ? Number(min) : null;
    const maxN = max ? Number(max) : null;
    const filtered = listings.filter((l) => {
      if (type && l.accommodation_type !== type) return false;
      if (area && String(l.area_id) !== area) return false;
      if (!includeFull && l.availability === 'occupied') return false;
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
  }, [listings, type, area, min, max, period, facs.join(','), sort, includeFull]);

  const activeFilterCount = [type, area, min, max, period, includeFull ? '1' : ''].filter(Boolean).length + facs.length;

  return (
    <div>
      <section className="bg-brand-900 text-white">
        <div className="mx-auto max-w-6xl px-4 pb-10 pt-10 md:pb-14 md:pt-14">
          <h1 className="max-w-2xl text-3xl font-extrabold leading-tight tracking-tight md:text-5xl">
            Find a hostel or room around UCC, <span className="text-accent">without the agent runaround.</span>
          </h1>
          <p className="mt-4 max-w-xl text-brand-100">
            Every listing is reviewed before it goes live, shows real prices per bed and period, and tells you when the
            provider last confirmed it is available. Free for students. Contact providers directly.
          </p>

          <div className="mt-6 grid gap-2 rounded-xl bg-white p-3 text-stone-900 shadow-lg sm:grid-cols-[1fr_1fr_auto]">
            <select className="input" value={type} onChange={(e) => set('type', e.target.value)} aria-label="Type">
              <option value="">All accommodation types</option>
              {Object.entries(TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select className="input" value={area} onChange={(e) => set('area', e.target.value)} aria-label="Area">
              <option value="">All areas around UCC</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <button className="btn btn-secondary" onClick={() => setShowFilters((s) => !s)}>
              More filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
            </button>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4">
        {showFilters && (
          <div className="card -mt-4 mb-6 grid gap-4 p-4 md:grid-cols-4">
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
            <div className="md:col-span-4">
              <button className="text-sm font-medium text-brand-800 underline" onClick={() => setParams({}, { replace: true })}>
                Clear all filters
              </button>
            </div>
          </div>
        )}

        <div className="my-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-stone-600">
            {listings ? `${results.length} place${results.length === 1 ? '' : 's'} found` : ' '}
          </p>
          <select className="input w-auto" value={sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sort">
            <option value="fresh">Recently confirmed first</option>
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
        </div>

        {error && <Alert kind="error">{error}</Alert>}
        {!listings && !error && <Spinner label="Finding places…" />}
        {listings && results.length === 0 && (
          <div className="card p-8 text-center">
            <p className="font-semibold">No listings match yet.</p>
            <p className="mt-1 text-sm text-stone-600">
              Aframora is new at UCC and listings are being added. Try fewer filters, or check back soon.
            </p>
            <Link to="/advertise" className="btn btn-primary mt-4">
              Own a hostel or room? List it free
            </Link>
          </div>
        )}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((l) => (
            <ListingCard key={l.id} listing={l} reconfirmDays={reconfirmDays} />
          ))}
        </div>
      </div>
    </div>
  );
}
