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
