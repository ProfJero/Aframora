import type {
  PhotoCategory,
  AccommodationType,
  Availability,
  ListingFull,
  ModerationStatus,
  PaymentPeriod,
  ProviderType,
  ReportReason,
  RoomType,
} from './types';

export const TYPE_LABELS: Record<AccommodationType, string> = {
  hostel: 'Hostel',
  single_room: 'Single room',
  shared_room: 'Shared room',
  apartment: 'Student apartment',
};

export const PERIOD_LABELS: Record<PaymentPeriod, string> = {
  month: 'per month',
  semester: 'per semester',
  academic_year: 'per academic year',
  other: '',
};

export const PERIOD_OPTIONS: Record<PaymentPeriod, string> = {
  month: 'Per month',
  semester: 'Per semester',
  academic_year: 'Per academic year',
  other: 'Other (describe)',
};

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  available: 'Available',
  limited: 'Few spaces left',
  occupied: 'Full / occupied',
  awaiting_confirmation: 'Awaiting confirmation',
};

export const STATUS_LABELS: Record<ModerationStatus, string> = {
  draft: 'Draft',
  pending_review: 'Pending review',
  changes_requested: 'Changes requested',
  rejected: 'Rejected',
  published: 'Published',
  paused: 'Paused',
  suspended: 'Suspended',
  removed: 'Removed',
};

export const PROVIDER_TYPE_LABELS: Record<ProviderType, string> = {
  landlord: 'Landlord / owner',
  hostel_manager: 'Hostel or property manager',
  agent: 'Agent',
};

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  scam: 'Possible scam or fake listing',
  not_available: 'No longer available',
  wrong_price: 'Price or charges are wrong',
  wrong_photos: 'Photos are misleading',
  wrong_location: 'Location is wrong',
  offensive: 'Offensive or inappropriate',
  other: 'Something else',
};

const cedi = new Intl.NumberFormat('en-GH', { maximumFractionDigits: 2 });

export function formatPrice(rt: Pick<RoomType, 'price_ghs' | 'payment_period' | 'period_note'>): string {
  const period = rt.payment_period === 'other' ? rt.period_note ?? '' : PERIOD_LABELS[rt.payment_period];
  return `GH₵${cedi.format(Number(rt.price_ghs))} ${period}`.trim();
}

/** Cheapest room option (shown on result cards as "from ..."). */
export function cheapestRoom(listing: ListingFull): RoomType | null {
  if (!listing.room_types?.length) return null;
  return [...listing.room_types].sort((a, b) => Number(a.price_ghs) - Number(b.price_ghs))[0];
}

export function daysSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

export function confirmedText(iso: string): string {
  const d = daysSince(iso);
  if (d === 0) return 'Confirmed today';
  if (d === 1) return 'Confirmed yesterday';
  return `Confirmed ${d} days ago`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Short human reference students can quote, e.g. AF-3F9A2C. */
export function listingRef(id: string): string {
  return `AF-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

/** Ghana numbers: 024 123 4567 -> 233241234567 (for wa.me / tel:). */
export function internationalNumber(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  if (digits.startsWith('233')) return digits;
  if (digits.startsWith('0')) return `233${digits.slice(1)}`;
  return digits;
}

export function whatsappLink(phone: string, listing: { id: string; title: string }): string {
  const text = `Hello, I found your listing "${listing.title}" on Aframora (ref ${listingRef(listing.id)}). Is it still available?`;
  return `https://wa.me/${internationalNumber(phone)}?text=${encodeURIComponent(text)}`;
}

export const PHOTO_CATEGORY_LABELS: Record<PhotoCategory, string> = {
  building: 'Building & outside',
  room: 'Rooms',
  washroom: 'Washroom',
  kitchen: 'Kitchen',
  common_area: 'Common areas',
  surroundings: 'Surroundings',
  other: 'Other',
};

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : formatDate(iso);
}
