// Generates icon/header/OG derivatives from the approved logo using sharp.
// Never modifies public/brand/sheguard-logo.png. Idempotent: skips when the source hash is unchanged.
// Zero-dependency macOS fallback: `sips -z 192 192 public/brand/sheguard-logo.png --out public/icons/icon-192.png`.
// If the source logo is missing, delegates to scripts/generate-icons-fallback.mjs.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';

const SRC = 'public/brand/sheguard-logo.png';
const STAMP = 'node_modules/.cache/sheguard-brand-assets.hash';
const IVORY = '#f8f8f0';
const OUTPUTS = [
  'public/icons/icon-192.png',
  'public/icons/icon-512.png',
  'public/icons/icon-maskable-512.png',
  'public/icons/apple-touch-icon.png',
  'public/icons/favicon-32.png',
  'public/icons/favicon-16.png',
  'public/brand/sheguard-logo-header.webp',
  'public/brand/sheguard-logo-header@2x.webp',
  'public/brand/sheguard-logo-loading.webp',
  'public/og/default-og.png',
];

if (!existsSync(SRC)) {
  console.warn(`[brand] ${SRC} not found; running procedural fallback (icons awaiting configuration).`);
  const r = spawnSync('node', ['scripts/generate-icons-fallback.mjs'], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

const srcBuf = readFileSync(SRC);
const hash = createHash('sha256').update(srcBuf).digest('hex');
if (existsSync(STAMP) && readFileSync(STAMP, 'utf8') === hash && OUTPUTS.every(existsSync)) {
  console.log('[brand] brand assets up to date');
  process.exit(0);
}

const { default: sharp } = await import('sharp');
const clear = { r: 0, g: 0, b: 0, alpha: 0 };
const out = (p) => {
  mkdirSync(dirname(p), { recursive: true });
  return p;
};
const contain = (size, background = clear) =>
  sharp(srcBuf).resize(size, size, { fit: 'contain', background });

await contain(192).png().toFile(out('public/icons/icon-192.png'));
await contain(512).png().toFile(out('public/icons/icon-512.png'));
// Maskable: logo at 80% safe zone centered on an opaque ivory canvas.
const inner = await contain(Math.round(512 * 0.8)).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: IVORY } })
  .composite([{ input: inner, gravity: 'center' }])
  .png()
  .toFile(out('public/icons/icon-maskable-512.png'));
await contain(180, IVORY).flatten({ background: IVORY }).png().toFile(out('public/icons/apple-touch-icon.png'));
await contain(32).png().toFile(out('public/icons/favicon-32.png'));
await contain(16).png().toFile(out('public/icons/favicon-16.png'));
await contain(256).webp({ quality: 90 }).toFile(out('public/brand/sheguard-logo-header.webp'));
await contain(512).webp({ quality: 90 }).toFile(out('public/brand/sheguard-logo-header@2x.webp'));
await contain(384).webp({ quality: 90 }).toFile(out('public/brand/sheguard-logo-loading.webp'));

// Open Graph card: brand-900 -> brand-700 gradient, logo left, wordmark right.
const W = 1200;
const H = 630;
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#480818"/><stop offset="1" stop-color="#682838"/>
  </linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <text x="640" y="300" font-family="Helvetica, Arial, sans-serif" font-size="96" font-weight="700" fill="#f8f8f0">SHEGUARD</text>
  <text x="644" y="370" font-family="Helvetica, Arial, sans-serif" font-size="34" fill="#c88868">Personal safety companion</text>
</svg>`);
const logo = await contain(460).png().toBuffer();
await sharp(svg)
  .composite([{ input: logo, left: 100, top: Math.round((H - 460) / 2) }])
  .png()
  .toFile(out('public/og/default-og.png'));

mkdirSync(dirname(STAMP), { recursive: true });
writeFileSync(STAMP, hash);
console.log(`[brand] generated ${OUTPUTS.length} derivatives`);
