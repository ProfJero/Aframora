export type UserRole = 'student' | 'provider' | 'admin';
export type ProviderType = 'landlord' | 'hostel_manager' | 'agent';
export type AccommodationType = 'hostel' | 'single_room' | 'shared_room' | 'apartment';
export type PaymentPeriod = 'month' | 'semester' | 'academic_year' | 'other';
export type Availability = 'available' | 'limited' | 'occupied' | 'awaiting_confirmation';
export type ModerationStatus =
  | 'draft'
  | 'pending_review'
  | 'changes_requested'
  | 'rejected'
  | 'published'
  | 'paused'
  | 'suspended'
  | 'removed';
export type ReportReason =
  | 'scam'
  | 'not_available'
  | 'wrong_price'
  | 'wrong_photos'
  | 'wrong_location'
  | 'offensive'
  | 'other';

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string | null;
  created_at: string;
}

export interface ProviderProfile {
  user_id: string;
  provider_type: ProviderType;
  display_name: string;
  phone: string;
  whatsapp: string | null;
  email: string | null;
  description: string | null;
  operating_area: string | null;
  agent_licence_no: string | null;
  phone_verified: boolean;
  status: 'active' | 'suspended';
  created_at: string;
}

export interface Area {
  id: number;
  name: string;
  slug: string;
  sort_order: number;
  active: boolean;
}

export interface Facility {
  id: number;
  name: string;
  slug: string;
  sort_order: number;
  active: boolean;
}

export interface RoomType {
  id?: string;
  listing_id?: string;
  label: string;
  occupants: number;
  price_ghs: number;
  payment_period: PaymentPeriod;
  period_note: string | null;
  available_beds: number | null;
  sort_order: number;
}

export type PhotoCategory = 'building' | 'room' | 'washroom' | 'kitchen' | 'common_area' | 'surroundings' | 'other';

export interface ListingPhoto {
  id: string;
  listing_id: string;
  storage: 'supabase' | 'cloudinary' | 'static';
  storage_path: string | null;
  public_id: string | null;
  url: string | null;
  width: number | null;
  height: number | null;
  category: PhotoCategory;
  room_type_id: string | null;
  caption: string | null;
  sort_order: number;
}

export interface Listing {
  id: string;
  provider_id: string;
  title: string;
  accommodation_type: AccommodationType;
  description: string;
  area_id: number | null;
  area_other: string | null;
  location_detail: string;
  distance_note: string | null;
  additional_charges: string | null;
  utilities_included: boolean | null;
  advance_note: string | null;
  availability: Availability;
  moderation_status: ModerationStatus;
  moderation_note: string | null;
  last_confirmed_at: string;
  published_at: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
  is_demo: boolean;
}

export interface ListingFull extends Listing {
  area: { name: string } | null;
  room_types: RoomType[];
  photos: ListingPhoto[];
  facilities: { facility_id: number }[];
  provider: Pick<
    ProviderProfile,
    'display_name' | 'phone' | 'whatsapp' | 'provider_type' | 'phone_verified' | 'agent_licence_no' | 'description'
  > | null;
}

/** PostgREST select string for a listing with everything a page needs. */
export const LISTING_SELECT = `*,
  area:areas(name),
  room_types:listing_room_types(*),
  photos:listing_photos(*),
  facilities:listing_facilities(facility_id),
  provider:provider_profiles(display_name, phone, whatsapp, provider_type, phone_verified, agent_licence_no, description)`;
