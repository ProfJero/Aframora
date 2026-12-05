import { compressImage } from './image';
import { API_URL, PHOTO_BUCKET, supabase } from './supabase';
import type { ListingPhoto, PhotoCategory } from './types';

let configPromise: Promise<{ cloudinary: boolean }> | null = null;

/** Whether Cloudinary is configured on the API worker (falls back to Supabase Storage). */
export function mediaConfig(): Promise<{ cloudinary: boolean }> {
  configPromise ??= fetch(`${API_URL}/v1/media/config`)
    .then((r) => r.json() as Promise<{ cloudinary: boolean }>)
    .catch(() => ({ cloudinary: false }));
  return configPromise;
}

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Please sign in again');
  return { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' };
}

async function workerPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: await authHeader(), body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? 'Request failed');
  return data;
}

interface Signed {
  cloud_name: string;
  api_key: string;
  signature: string;
  timestamp: string;
  folder: string;
  tags: string;
  allowed_formats: string;
}

export async function uploadListingPhoto(opts: {
  listingId: string;
  userId: string;
  file: File;
  category: PhotoCategory;
  roomTypeId: string | null;
  sortOrder: number;
}): Promise<ListingPhoto> {
  const blob = await compressImage(opts.file);
  const { cloudinary } = await mediaConfig();
  let row: Partial<ListingPhoto>;

  if (cloudinary) {
    const s = await workerPost<Signed>('/v1/media/sign', { listing_id: opts.listingId });
    const form = new FormData();
    form.append('file', blob, opts.file.name.replace(/\.[^.]+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.jpg'));
    form.append('api_key', s.api_key);
    form.append('timestamp', s.timestamp);
    form.append('signature', s.signature);
    form.append('folder', s.folder);
    form.append('tags', s.tags);
    form.append('allowed_formats', s.allowed_formats);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${s.cloud_name}/image/upload`, { method: 'POST', body: form });
    const up = (await res.json()) as { public_id?: string; secure_url?: string; width?: number; height?: number; error?: { message: string } };
    if (!res.ok || !up.public_id) throw new Error(up.error?.message ?? 'Upload failed');
    row = { storage: 'cloudinary', public_id: up.public_id, url: up.secure_url, width: up.width, height: up.height };
  } else {
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${opts.userId}/${opts.listingId}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: blob.type });
    if (up.error) throw up.error;
    row = { storage: 'supabase', storage_path: path };
  }

  const { data, error } = await supabase
    .from('listing_photos')
    .insert({
      ...row,
      listing_id: opts.listingId,
      category: opts.category,
      room_type_id: opts.roomTypeId,
      sort_order: opts.sortOrder,
    })
    .select('*')
    .single();
  if (error) {
    await removeAsset({ ...(row as ListingPhoto), listing_id: opts.listingId }).catch(() => {});
    throw error;
  }
  return data as ListingPhoto;
}

async function removeAsset(p: Pick<ListingPhoto, 'storage' | 'storage_path' | 'public_id' | 'listing_id'>) {
  if (p.storage === 'cloudinary' && p.public_id) {
    await workerPost('/v1/media/delete', { listing_id: p.listing_id, public_id: p.public_id });
  } else if (p.storage_path) {
    await supabase.storage.from(PHOTO_BUCKET).remove([p.storage_path]);
  }
}

export async function deleteListingPhoto(p: ListingPhoto): Promise<void> {
  // Remove the file first (the worker checks ownership against the listing), then the row.
  await removeAsset(p).catch((e) => console.warn('asset delete failed', e));
  const { error } = await supabase.from('listing_photos').delete().eq('id', p.id);
  if (error) throw error;
}
