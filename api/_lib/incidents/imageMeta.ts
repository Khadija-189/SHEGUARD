/**
 * Image type detection by magic bytes and lossless metadata stripping for JPEG, PNG and WebP.
 *
 * Decision: no `sharp`. It is a native binary (tens of MB, platform-specific builds) that is heavy for a
 * serverless function, and re-encoding would also lose quality. Metadata lives in well-defined
 * containers, so we remove them at the container level without touching pixel data:
 *   JPEG: APP1 (EXIF incl. GPS, XMP), APP13 (IPTC/Photoshop), COM comments.
 *   PNG:  eXIf, tEXt, zTXt, iTXt, tIME chunks.
 *   WebP: EXIF and XMP chunks (and the matching VP8X flags).
 * A file that cannot be parsed cleanly is rejected, so stripping can never be silently skipped.
 */

export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';
export const IMAGE_EXT: Record<ImageType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function detectImageType(b: Buffer): ImageType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export interface StripResult {
  data: Buffer;
  /** Kinds of metadata that were present and removed, e.g. ["exif", "xmp"]. Empty when none. */
  removed: string[];
}

function stripJpeg(b: Buffer): StripResult | null {
  const out: Buffer[] = [b.subarray(0, 2)];
  const removed = new Set<string>();
  let i = 2;
  let sawScan = false;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    while (b[i + 1] === 0xff) i++; // fill bytes
    const marker = b[i + 1];
    if (marker === undefined) return null;
    if (marker === 0xd9) {
      out.push(b.subarray(i, i + 2));
      return sawScan ? { data: Buffer.concat(out), removed: [...removed] } : null;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      out.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > b.length) return null;
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) return null;
    const seg = b.subarray(i, i + 2 + len);
    if (marker === 0xda) {
      // Start of scan: the entropy-coded data follows to the end of the file; copy it untouched.
      sawScan = true;
      out.push(b.subarray(i));
      return { data: Buffer.concat(out), removed: [...removed] };
    }
    if (marker === 0xe1) {
      removed.add(seg.toString('latin1', 4, 8) === 'Exif' ? 'exif' : 'xmp');
    } else if (marker === 0xed) {
      removed.add('iptc');
    } else if (marker === 0xfe) {
      removed.add('comment');
    } else {
      out.push(seg);
    }
    i += 2 + len;
  }
  return null;
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

function stripPng(b: Buffer): StripResult | null {
  const out: Buffer[] = [b.subarray(0, 8)];
  const removed = new Set<string>();
  let i = 8;
  let first = true;
  while (i + 12 <= b.length) {
    const len = b.readUInt32BE(i);
    const type = b.toString('latin1', i + 4, i + 8);
    const end = i + 12 + len;
    if (end > b.length) return null;
    if (first && type !== 'IHDR') return null;
    first = false;
    if (PNG_DROP.has(type)) removed.add(type === 'eXIf' ? 'exif' : type === 'tIME' ? 'time' : 'text');
    else out.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') return i === b.length ? { data: Buffer.concat(out), removed: [...removed] } : null;
  }
  return null;
}

function stripWebp(b: Buffer): StripResult | null {
  const riffSize = b.readUInt32LE(4);
  if (riffSize + 8 !== b.length) return null;
  const chunks: Buffer[] = [];
  const removed = new Set<string>();
  let i = 12;
  while (i + 8 <= b.length) {
    const fourcc = b.toString('latin1', i, i + 4);
    const size = b.readUInt32LE(i + 4);
    const end = i + 8 + size + (size % 2);
    if (end > b.length) return null;
    if (fourcc === 'EXIF') removed.add('exif');
    else if (fourcc === 'XMP ') removed.add('xmp');
    else {
      const chunk = Buffer.from(b.subarray(i, end));
      if (fourcc === 'VP8X' && size >= 10) chunk[8] = chunk[8]! & ~(0x08 | 0x04); // clear EXIF + XMP flags
      chunks.push(chunk);
    }
    i = end;
  }
  if (i !== b.length || chunks.length === 0) return null;
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  head.write('WEBP', 8, 'latin1');
  return { data: Buffer.concat([head, body]), removed: [...removed] };
}

/** Strips metadata. Returns null when the file is not a well-formed image of the given type. */
export function stripImageMetadata(b: Buffer, type: ImageType): StripResult | null {
  try {
    if (type === 'image/jpeg') return stripJpeg(b);
    if (type === 'image/png') return stripPng(b);
    return stripWebp(b);
  } catch {
    return null;
  }
}
