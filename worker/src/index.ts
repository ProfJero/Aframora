/**
 * Aframora API worker
 *
 * Small, separate API that sits beside the Pages site:
 *   GET  /health          liveness check
 *   POST /v1/reports      student reports a listing (validated, rate-limited per hashed IP)
 *   POST /v1/contacts     records a WhatsApp/phone click (privacy-friendly, no personal data)
 *   cron (daily)          flags listings whose availability has not been reconfirmed
 *
 * It talks to Supabase with the publishable key and calls api_* database
 * functions that only work with API_TOKEN (its hash is stored in the database).
 */

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  ALLOWED_ORIGINS: string;
  API_TOKEN: string;
  IP_HASH_SALT: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPORT_REASONS = new Set([
  'scam',
  'not_available',
  'wrong_price',
  'wrong_photos',
  'wrong_location',
  'offensive',
  'other',
]);
const CHANNELS = new Set(['whatsapp', 'phone']);
const MAX_BODY_BYTES = 4096;

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  const list = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
  if (list.includes(origin)) return origin;
  // Pages preview deployments: https://<hash>.aframora.pages.dev
  if (/^https:\/\/[a-z0-9-]+\.aframora\.pages\.dev$/.test(origin)) return origin;
  return null;
}

function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(data: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) },
  });
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, 'Request too large');
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'Body must be a JSON object');
  }
}

function optionalString(value: unknown, max: number, field: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new HttpError(400, `${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new HttpError(400, `${field} is too long (max ${max})`);
  return trimmed || null;
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function rpc(env: Env, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_token: env.API_TOKEN, ...args }),
  });
  const text = await res.text();
  if (!res.ok) {
    let message = 'Database error';
    try {
      message = (JSON.parse(text) as { message?: string }).message ?? message;
    } catch {
      /* keep default */
    }
    // Map known database errors to user-facing statuses.
    if (/too many reports/i.test(message)) throw new HttpError(429, 'Too many reports. Please try again later.');
    if (/listing not found/i.test(message)) throw new HttpError(404, 'Listing not found');
    console.error(`rpc ${fn} failed`, res.status, message);
    throw new HttpError(502, 'Could not save right now. Please try again.');
  }
  return text ? JSON.parse(text) : null;
}

async function handleReport(request: Request, env: Env): Promise<unknown> {
  const body = await readJson(request);
  const listingId = body.listing_id;
  const reason = body.reason;
  if (typeof listingId !== 'string' || !UUID_RE.test(listingId)) throw new HttpError(400, 'Invalid listing_id');
  if (typeof reason !== 'string' || !REPORT_REASONS.has(reason)) throw new HttpError(400, 'Invalid reason');
  const details = optionalString(body.details, 1000, 'details');
  const contact = optionalString(body.contact, 120, 'contact');
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const ipHash = await sha256Hex(`${env.IP_HASH_SALT}:${ip}`);
  const id = await rpc(env, 'api_submit_report', {
    p_listing: listingId,
    p_reason: reason,
    p_details: details,
    p_contact: contact,
    p_ip_hash: ipHash,
  });
  return { ok: true, report_id: id };
}

async function parseContact(request: Request): Promise<{ listingId: string; channel: string }> {
  const body = await readJson(request);
  const listingId = body.listing_id;
  const channel = body.channel;
  if (typeof listingId !== 'string' || !UUID_RE.test(listingId)) throw new HttpError(400, 'Invalid listing_id');
  if (typeof channel !== 'string' || !CHANNELS.has(channel)) throw new HttpError(400, 'Invalid channel');
  return { listingId, channel };
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origin = allowedOrigin(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: origin ? 204 : 403, headers: corsHeaders(origin) });
    }

    try {
      if (url.pathname === '/health' && request.method === 'GET') {
        return json({ ok: true, service: 'aframora-api', time: new Date().toISOString() }, 200, origin);
      }

      // Browser writes must come from the Aframora site.
      if (request.method === 'POST' && !origin) throw new HttpError(403, 'Origin not allowed');

      if (url.pathname === '/v1/reports' && request.method === 'POST') {
        return json(await handleReport(request, env), 201, origin);
      }

      if (url.pathname === '/v1/contacts' && request.method === 'POST') {
        const { listingId, channel } = await parseContact(request);
        // Do not make the student wait for analytics.
        ctx.waitUntil(
          rpc(env, 'api_record_contact', { p_listing: listingId, p_channel: channel }).catch((e) =>
            console.error('contact click', e),
          ),
        );
        return new Response(null, { status: 202, headers: corsHeaders(origin) });
      }

      throw new HttpError(404, 'Not found');
    } catch (err) {
      if (err instanceof HttpError) return json({ ok: false, error: err.message }, err.status, origin);
      console.error('unhandled', err);
      return json({ ok: false, error: 'Something went wrong' }, 500, origin);
    }
  },

  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    const result = await rpc(env, 'api_mark_stale', {});
    console.log('mark-stale', JSON.stringify(result));
  },
} satisfies ExportedHandler<Env>;
