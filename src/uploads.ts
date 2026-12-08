// Bilder hochladen und speichern.
//
// Erlaubt sind JPEG, PNG und WebP bis 5 MB. Wir prüfen nicht den Dateinamen,
// sondern die ersten Bytes der Datei ("magische Zahl"): Daran erkennt man das
// echte Format, auch wenn jemand eine Datei umbenannt hat.
//
// Gespeichert wird unter einem zufälligen Namen im Ordner UPLOAD_DIR.
// Ausgeliefert werden die Dateien unter /uploads/<name> (siehe app.ts).

import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.ts';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Erkennt das Bildformat an den ersten Bytes. Gibt die Dateiendung zurück oder null.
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
  // Beispielbilder aus den Testdaten liegen nicht im Upload-Ordner
  if (path.startsWith('beispiel:')) return;
  await unlink(join(config.uploadDir, path)).catch(() => {});
}

// Adresse, unter der der Browser das Bild lädt.
// Testdaten verweisen mit "beispiel:" auf mitgelieferte Bilder in public/beispiele.
export function uploadUrl(path: string): string {
  if (path.startsWith('beispiel:')) return `/static/beispiele/${path.slice('beispiel:'.length)}`;
  return `/uploads/${path}`;
}

// Aus einem Formularfeld die hochgeladenen Dateien holen (leere Felder überspringen)
export function filesFrom(value: unknown): File[] {
  const list = Array.isArray(value) ? value : [value];
  return list.filter((item): item is File => item instanceof File && item.size > 0);
}
