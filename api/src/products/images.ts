/**
 * Procesamiento de fotos de producto. Sin Nest ni base de datos: recibe bytes
 * y devuelve bytes.
 *
 * Cada foto se re-codifica en dos WEBP (grande y miniatura). Además de bajar
 * el peso, eso comprueba que de verdad sea una imagen, aplica la rotación de
 * las fotos de celular y descarta los metadatos (que incluyen el GPS).
 */
import sharp from 'sharp';

const FULL = { maxSide: 1600, quality: 82 };
const THUMB = { maxSide: 640, quality: 78 };

/** Se detectan por el contenido: lo que declara el navegador no prueba nada. */
const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif']);
/** Para no decodificar una "bomba": un PNG chico que ocupa gigas en memoria. */
const MAX_PIXELS = 50_000_000;

export const CONTENT_TYPE = 'image/webp';
export const EXTENSION = '.webp';

// El hosting es compartido: un solo hilo por foto y sin caché en memoria.
sharp.concurrency(1);
sharp.cache(false);

/** El archivo no es una imagen aceptada. El mensaje va al cliente. */
export class InvalidImageError extends Error {}

export interface ProcessedImage {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
}

const encode = (content: Buffer, { maxSide, quality }: typeof FULL) =>
  sharp(content, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
    .autoOrient()
    .resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality })
    .toBuffer({ resolveWithObject: true });

export async function processImage(content: Buffer, filename: string): Promise<ProcessedImage> {
  try {
    const { format, width, height } = await sharp(content, { limitInputPixels: false }).metadata();
    if (!ACCEPTED_FORMATS.has(format)) {
      throw new InvalidImageError(
        `'${filename}' no es un formato soportado (${format}). ` +
          'Formatos permitidos: JPG, PNG, WEBP o GIF.',
      );
    }
    if (width * height > MAX_PIXELS) {
      throw new InvalidImageError(`'${filename}' tiene demasiados píxeles.`);
    }

    const full = await encode(content, FULL);
    const thumb = await encode(content, THUMB);
    return {
      full: full.data,
      thumb: thumb.data,
      width: full.info.width,
      height: full.info.height,
    };
  } catch (error) {
    if (error instanceof InvalidImageError) throw error;
    throw new InvalidImageError(`'${filename}' no es una imagen válida.`);
  }
}
