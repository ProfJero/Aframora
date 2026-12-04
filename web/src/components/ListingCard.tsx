import { Link } from 'react-router-dom';
import { TYPE_LABELS, cheapestRoom, formatPrice } from '../lib/format';
import { photoUrl } from '../lib/supabase';
import type { ListingFull } from '../lib/types';
import { AvailabilityBadge, FreshnessBadge } from './ui';

export default function ListingCard({ listing, reconfirmDays }: { listing: ListingFull; reconfirmDays?: number }) {
  const cover = [...(listing.photos ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0];
  const cheapest = cheapestRoom(listing);
  const area = listing.area?.name ?? listing.area_other ?? '';

  return (
    <Link
      to={`/listing/${listing.id}`}
      className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="relative aspect-[4/3] bg-stone-200">
        {cover ? (
          <img
            src={photoUrl(cover.storage_path)}
            alt={listing.title}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-stone-500">No photo</div>
        )}
        <div className="absolute left-2 top-2">
          <AvailabilityBadge availability={listing.availability} />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
          {TYPE_LABELS[listing.accommodation_type]} · {area}
        </div>
        <h3 className="font-semibold leading-snug text-stone-900 group-hover:text-brand-800">{listing.title}</h3>
        {cheapest && (
          <p className="text-sm">
            <span className="text-stone-500">{listing.room_types.length > 1 ? 'From ' : ''}</span>
            <span className="font-bold text-brand-900">{formatPrice(cheapest)}</span>
            {listing.room_types.length > 1 && (
              <span className="text-stone-500"> · {listing.room_types.length} room options</span>
            )}
          </p>
        )}
        <div className="mt-auto pt-1">
          <FreshnessBadge
            lastConfirmed={listing.last_confirmed_at}
            availability={listing.availability}
            reconfirmDays={reconfirmDays}
          />
        </div>
      </div>
    </Link>
  );
}
