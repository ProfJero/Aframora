import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export const PHOTO_BUCKET = 'listing-photos';
export const API_URL = import.meta.env.VITE_API_URL as string;

export interface PhotoRef {
  storage?: 'supabase' | 'cloudinary' | 'static';
  storage_path?: string | null;
  url?: string | null;
}

/**
 * Public URL for a listing photo. Cloudinary photos are resized and converted
 * (WebP/AVIF, auto quality) on delivery, which keeps pages light on mobile data.
 */
export function photoUrl(photo: PhotoRef, width = 800): string {
  if (photo.storage === 'cloudinary' && photo.url) {
    return photo.url.replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${width}/`);
  }
  if (photo.storage === 'static' && photo.url) return photo.url;
  return supabase.storage.from(PHOTO_BUCKET).getPublicUrl(photo.storage_path ?? '').data.publicUrl;
}

/** Turn a Supabase/PostgREST error into a readable message. */
export function errorMessage(err: unknown): string {
  if (!err) return 'Something went wrong';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  const e = err as { message?: string; details?: string };
  return e.message || e.details || 'Something went wrong';
}
