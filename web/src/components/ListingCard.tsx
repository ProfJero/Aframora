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
  const cover = coverPhoto(listing);
  const cheapest = cheapestRoom(listing);
  const area = listing.area?.name ?? listing.area_other ?? '';
  const verified = listing.provider?.phone_verified;

  return (
    <Link
      to={`/listing/${listing.id}`}
      className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-stone-200">
        {cover ? (
          <img
            src={photoUrl(cover, 600)}
            alt={listing.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-stone-500">No photo yet</div>
        )}
        <div className="absolute left-2 top-2">
          <AvailabilityBadge availability={listing.availability} />
        </div>
        {listing.photos.length > 1 && (
          <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white">
            📷 {listing.photos.length}
          </span>
        )}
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
