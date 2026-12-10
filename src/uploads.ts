// Image uploads.
//
// JPEG, PNG and WebP up to 5 MB are accepted. The format is detected from the
// first bytes of the file ("magic number"), not from its name, so renamed
// files are recognised correctly.
//
// Files are stored under a random name in UPLOAD_DIR and served at
// /uploads/<name> (see app.ts).

import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.ts';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Detects the image format from the first bytes. Returns the file extension or null.
function detectImageType(bytes: Uint8Array): string | null {
  const startsWith = (...values: number[]) => values.every((value, i) => bytes[i] === value);
  if (startsWith(0xff, 0xd8, 0xff)) return 'jpg';
  if (startsWith(0x89, 0x50, 0x4e, 0x47)) return 'png';
  // WebP: "RIFF" .... "WEBP"
  if (startsWith(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return 'webp';
  }
  return null;
}

export type SaveResult = { ok: true; path: string } | { ok: false; error: string };

export async function saveImage(file: File): Promise<SaveResult> {
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: `Das Bild „${file.name}“ ist größer als 5 MB.` };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const extension = detectImageType(bytes);
  if (!extension) {
    return { ok: false, error: `„${file.name}“ ist kein JPEG-, PNG- oder WebP-Bild.` };
  }

  const name = `${randomBytes(16).toString('hex')}.${extension}`;
  await mkdir(config.uploadDir, { recursive: true });
  await writeFile(join(config.uploadDir, name), bytes);
  return { ok: true, path: name };
}

export async function deleteImage(path: string): Promise<void> {
  // Sample images of the seed data do not live in the upload folder
  if (path.startsWith('beispiel:')) return;
  await unlink(join(config.uploadDir, path)).catch(() => {});
}

// URL the browser loads the image from.
// Seed data uses the "beispiel:" prefix for bundled images in public/beispiele.
export function uploadUrl(path: string): string {
  if (path.startsWith('beispiel:')) return `/static/beispiele/${path.slice('beispiel:'.length)}`;
  return `/uploads/${path}`;
}

// ---------- Instance logo ----------
//
// The admin page renders the uploaded logo in the browser in several sizes
// (public/logo-upload.js) and sends them all as PNG:
//   kopf  next to the instance name in the header (96 px high)
//   32    favicon (browser tab)
//   180   home screen icon on iPhones
//   192   app icon on Android (web app manifest)
//   512   app icon, splash screen, preview image for links (og:image) and the federated instance actor
// They are stored as <name>-<size>.png in UPLOAD_DIR; <name> is in the settings.

export const LOGO_SIZES = ['kopf', '32', '180', '192', '512'] as const;
export type LogoSize = (typeof LOGO_SIZES)[number];

export async function saveLogo(files: Record<LogoSize, File | undefined>): Promise<SaveResult> {
  const name = `logo-${randomBytes(8).toString('hex')}`;
  const images: [LogoSize, Uint8Array][] = [];
  for (const size of LOGO_SIZES) {
    const file = files[size];
    if (!file || file.size > MAX_IMAGE_BYTES) return { ok: false, error: 'Das Logo konnte nicht verarbeitet werden.' };
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (detectImageType(bytes) !== 'png') return { ok: false, error: 'Das Logo konnte nicht verarbeitet werden.' };
    images.push([size, bytes]);
  }
  await mkdir(config.uploadDir, { recursive: true });
  for (const [size, bytes] of images) await writeFile(join(config.uploadDir, `${name}-${size}.png`), bytes);
  return { ok: true, path: name };
}

export async function deleteLogo(name: string): Promise<void> {
  for (const size of LOGO_SIZES) await unlink(join(config.uploadDir, `${name}-${size}.png`)).catch(() => {});
}

// URL of one logo size (served by GET /logo/:size, see site/routes.ts).
// The name is appended so browsers load a new logo right away.
export function logoUrl(name: string, size: LogoSize): string {
  return `/logo/${size}?v=${name}`;
}

// Uploaded files of a form field (empty fields are skipped)
export function filesFrom(value: unknown): File[] {
  const list = Array.isArray(value) ? value : [value];
  return list.filter((item): item is File => item instanceof File && item.size > 0);
}
