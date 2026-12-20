import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';

const MAX_BYTES = 15 * 1024 * 1024; // El mismo tope que la API.
const TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};
const HEIC = new Set(['.heic', '.heif']);

/** Las fotos del iPhone son HEIC, que la API no acepta. `sips` viene con macOS. */
async function heicToJpeg(path) {
  const dir = await mkdtemp(join(tmpdir(), 'vaconyapa-foto-'));
  try {
    const out = join(dir, 'foto.jpg');
    await promisify(execFile)('sips', ['-s', 'format', 'jpeg', '-Z', '2400', path, '--out', out]);
    return await readFile(out);
  } catch {
    throw new Error(`No se pudo convertir ${path}: pasala a JPG y probá de nuevo.`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function readPhoto(path) {
  const extension = extname(path).toLowerCase();
  if (!isAbsolute(path)) throw new Error(`La ruta de la foto tiene que ser completa: ${path}`);
  if (!TYPES[extension] && !HEIC.has(extension)) {
    throw new Error(`No es una foto JPG, PNG, WEBP, GIF o HEIC: ${path}`);
  }
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) throw new Error(`No existe la foto: ${path}`);

  const heic = HEIC.has(extension);
  const content = heic ? await heicToJpeg(path) : await readFile(path);
  if (content.length > MAX_BYTES) throw new Error(`La foto pesa más de 15 MB: ${path}`);
  return new File([content], heic ? `${basename(path, extname(path))}.jpg` : basename(path), {
    type: heic ? 'image/jpeg' : TYPES[extension],
  });
}

/** Lee todas antes de tocar la tienda: si una está mal, no se sube ninguna. */
export async function photosForm(paths) {
  const form = new FormData();
  for (const path of paths) form.append('files', await readPhoto(path));
  return form;
}
