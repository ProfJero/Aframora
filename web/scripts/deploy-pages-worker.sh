#!/usr/bin/env bash
# Fallback Pages deploy: bundles dist/ into one _worker.js and uploads it with the
# account API token only (no asset-upload JWT). Use when `wrangler pages deploy`
# cannot upload static assets, e.g. behind a proxy that rewrites Authorization.
# Prefer the GitHub Actions workflow (.github/workflows/deploy.yml) for normal deploys.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID}"
: "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN}"
PROJECT="${PAGES_PROJECT:-aframora}"
npm run build
node scripts/bundle-pages-worker.mjs
curl -fsS -X POST "https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/pages/projects/${PROJECT}/deployments" \
  -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
  -F "manifest={}" -F "branch=main" \
  -F "commit_message=$(git log -1 --pretty=%s 2>/dev/null || echo manual)" \
  -F "_worker.js=@dist-worker/_worker.js;type=application/javascript+module" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);if(!r.success){console.error(r.errors);process.exit(1)}console.log("Deployed:",r.result.url)})'
