import { useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { TYPE_LABELS, cheapestRoom, formatPrice } from '../lib/format';
import { photoUrl } from '../lib/supabase';
import type { ListingFull } from '../lib/types';
import { AvailabilityBadge, FreshnessBadge } from './ui';

/** Cover = first building photo if there is one, otherwise the first photo. */
export function coverPhoto(listing: ListingFull) {
  const sorted = [...(listing.photos ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  return sorted[0] ?? null;
}

export default function ListingCard({ listing, reconfirmDays }: { listing: ListingFull; reconfirmDays?: number }) {
  const gallery = [...(listing.photos ?? [])].sort((a, b) => a.sort_order - b.sort_order).slice(0, 5);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const go = (e: MouseEvent, dir: number) => {
    e.preventDefault();
    e.stopPropagation();
    const el = track.current;
    if (el) el.scrollTo({ left: (index + dir) * el.clientWidth, behavior: 'smooth' });
  };
  const cheapest = cheapestRoom(listing);
  const area = listing.area?.name ?? listing.area_other ?? '';
  const verified = listing.provider?.phone_verified;

  return (
    <Link
      to={`/listing/${listing.id}`}
      className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-stone-200">
        {gallery.length ? (
          <div
            ref={track}
            className="flex h-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
            onScroll={(e) => {
              const el = e.currentTarget;
              setIndex(Math.round(el.scrollLeft / el.clientWidth));
            }}
          >
            {gallery.map((p, i) => (
              <img
                key={p.id}
                src={photoUrl(p, 600)}
                alt={i === 0 ? listing.title : ''}
                loading="lazy"
                className="h-full w-full shrink-0 snap-center object-cover transition duration-300 group-hover:scale-[1.02]"
              />
            ))}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-stone-500">No photo yet</div>
        )}
        {gallery.length > 1 && (
          <>
            <button
              aria-label="Previous photo"
              onClick={(e) => go(e, -1)}
              className="absolute left-2 top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-stone-800 shadow group-hover:flex disabled:opacity-0"
              disabled={index === 0}
            >
              ‹
            </button>
            <button
              aria-label="Next photo"
              onClick={(e) => go(e, 1)}
              className="absolute right-2 top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-stone-800 shadow group-hover:flex disabled:opacity-0"
              disabled={index === gallery.length - 1}
            >
              ›
            </button>
            <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1">
              {gallery.map((p, i) => (
                <span key={p.id} className={`h-1.5 rounded-full bg-white shadow transition-all ${i === index ? 'w-4' : 'w-1.5 opacity-60'}`} />
              ))}
            </div>
          </>
        )}
        <div className="absolute left-2 top-2 flex gap-1">
          <AvailabilityBadge availability={listing.availability} />
          {listing.is_demo && <span className="badge bg-white/90 text-stone-700 shadow-sm">Sample</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">
          {TYPE_LABELS[listing.accommodation_type]} · {area}
        </div>
        <h3 className="line-clamp-2 font-semibold leading-snug text-stone-900 group-hover:text-brand-800">
          {listing.title}
        </h3>
        {cheapest && (
          <p className="text-sm">
            <span className="text-stone-500">{listing.room_types.length > 1 ? 'From ' : ''}</span>
            <span className="text-base font-bold text-brand-900">{formatPrice(cheapest)}</span>
          </p>
        )}
        {listing.room_types.length > 1 && (
          <p className="text-xs text-stone-500">
            {listing.room_types
              .slice()
              .sort((a, b) => a.occupants - b.occupants)
              .map((r) => r.label)
              .join(' · ')}
          </p>
        )}
        <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
          <FreshnessBadge
            lastConfirmed={listing.last_confirmed_at}
            availability={listing.availability}
            reconfirmDays={reconfirmDays}
          />
          {verified && <span className="badge bg-sky-100 text-sky-800">✓ Verified phone</span>}
        </div>
      </div>
    </Link>
  );
}
