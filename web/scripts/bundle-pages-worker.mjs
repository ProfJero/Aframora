// Packs the built site (dist/) into a single Pages "advanced mode" _worker.js.
// Used when static assets cannot be uploaded the normal way (see README → Deploying).
import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const out = new URL('../dist-worker/', import.meta.url).pathname;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};
const TEXT = new Set(['.html', '.js', '.css', '.svg', '.json', '.txt']);
const SKIP = new Set(['/_headers', '/_redirects']);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = {};
for (const file of walk(dist)) {
  const path = '/' + relative(dist, file).split('\\').join('/');
  if (SKIP.has(path)) continue;
  const ext = extname(file);
  const buf = readFileSync(file);
  files[path] = TEXT.has(ext)
    ? { type: TYPES[ext], text: buf.toString('utf8') }
    : { type: TYPES[ext] ?? 'application/octet-stream', b64: buf.toString('base64') };
}

const worker = `
const FILES = ${JSON.stringify(files)};
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
function body(f) {
  if (f.text !== undefined) return f.text;
  const bin = atob(f.b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405 });
    }
    let path = url.pathname;
    let file = FILES[path];
    if (!file && path.startsWith('/assets/')) return new Response('Not found', { status: 404, headers: SECURITY });
    if (!file) { path = '/index.html'; file = FILES[path]; } // SPA fallback
    const cache = path.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=0, must-revalidate';
    return new Response(request.method === 'HEAD' ? null : body(file), {
      headers: { 'Content-Type': file.type, 'Cache-Control': cache, ...SECURITY },
    });
  },
};
`;

mkdirSync(out, { recursive: true });
writeFileSync(join(out, '_worker.js'), worker);
console.log(`Bundled ${Object.keys(files).length} files into dist-worker/_worker.js (${(worker.length / 1024).toFixed(0)} KiB)`);
