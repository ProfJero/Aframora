import { API_URL } from './supabase';
import type { ReportReason } from './types';

/** Fire-and-forget click counter; never blocks opening WhatsApp or the dialler. */
export function trackContact(listingId: string, channel: 'whatsapp' | 'phone'): void {
  const body = JSON.stringify({ listing_id: listingId, channel });
  try {
    if (navigator.sendBeacon?.(`${API_URL}/v1/contacts`, body)) return;
  } catch {
    /* fall through */
  }
  fetch(`${API_URL}/v1/contacts`, { method: 'POST', body, keepalive: true }).catch(() => {});
}

export async function submitReport(input: {
  listing_id: string;
  reason: ReportReason;
  details?: string;
  contact?: string;
}): Promise<void> {
  const res = await fetch(`${API_URL}/v1/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? 'Could not send your report');
  }
}

let lastEvent = '';

/** Anonymous usage counter for the owner dashboard (no cookies, no personal data). */
export function trackEvent(
  event: 'page_view' | 'search' | 'listing_view',
  extra: { listing_id?: string; area_id?: number } = {},
): void {
  const path = window.location.pathname + (event === 'search' ? window.location.search : '');
  const key = `${event}|${path}|${extra.listing_id ?? ''}`;
  if (key === lastEvent) return; // ignore duplicate fires (StrictMode, re-renders)
  lastEvent = key;
  const body = JSON.stringify({ event, path, referrer: document.referrer || null, ...extra });
  try {
    if (navigator.sendBeacon?.(`${API_URL}/v1/events`, body)) return;
  } catch {
    /* fall through */
  }
  fetch(`${API_URL}/v1/events`, { method: 'POST', body, keepalive: true }).catch(() => {});
}
