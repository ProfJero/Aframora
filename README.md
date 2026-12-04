# Aframora — UCC student accommodation marketplace

Students find hostels, single rooms, shared rooms and student apartments around the
University of Cape Coast. Landlords and hostel managers list for free; every listing is
reviewed before it goes live and must be reconfirmed regularly to stay visible.

| Part | Where it runs | Folder |
|------|---------------|--------|
| Web app (students, providers, admins) | Cloudflare Pages — https://aframora.pages.dev | `web/` |
| API worker (reports, contact counts, daily freshness job) | Cloudflare Workers — https://aframora-api.aframora.workers.dev | `worker/` |
| Database, auth, photo storage | Supabase (Postgres + RLS) | `supabase/migrations/` |

## What is in this first version

- **Search** by type, UCC area, budget, payment period and facilities; results sorted by most
  recently confirmed. Browsing needs no account.
- **Listing pages** with a price table per room type (e.g. "2 in a room — GH₵6,000 per
  academic year"), utilities, advance payment and other compulsory charges, facilities,
  "confirmed N days ago" badge, provider type (owner / manager / agent + licence number),
  phone-verified badge, WhatsApp and call buttons, safety notice and **Report this listing**.
- **Provider dashboard**: profile, create/edit listings with multiple room options, photo
  upload (resized to WebP in the browser), submit for review, pause/resume, one-tap
  "Still available" reconfirmation, moderation notes, contact-click counts.
- **Admin**: review queue (approve / request changes / reject with reason), all listings
  (suspend / remove / reinstate), reports, providers (verify phone, suspend), areas and
  freshness settings, headline stats. Every moderation action is logged.

## Rules enforced in the database (not just the UI)

- Providers can only see and change their own profile, listings, room types and photos.
- Providers can never publish, feature, verify or un-suspend themselves.
- Changing details, prices, room options or photos of a live listing sends it back to review.
- The public only sees published listings confirmed within `stale_hide_days` (default 28).
  The daily worker job flags listings not reconfirmed within `reconfirm_days` (default 14).
- Reports and contact clicks are written only through the worker (shared token whose
  SHA-256 hash is stored in `private.api_tokens`); reports are rate-limited per hashed IP.

## Local development

```bash
cd web && npm install && npm run dev        # http://localhost:5173
cd worker && npm install && npx wrangler dev
```

`web/.env.development` / `.env.production` hold only public values (Supabase URL,
publishable key, API URL).

## Deploying

```bash
cd web && npm run build && npx wrangler pages deploy dist --project-name aframora --branch main
cd worker && npx wrangler deploy
```

Worker secrets: `API_TOKEN` (its hash must be in `private.api_tokens`) and `IP_HASH_SALT`:

```bash
npx wrangler secret put API_TOKEN
npx wrangler secret put IP_HASH_SALT
```

## Making someone an admin

After they sign up, run in the Supabase SQL editor:

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'person@example.com');
```
