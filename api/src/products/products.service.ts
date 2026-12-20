import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { z } from 'zod';

import { ApiError } from '../common/http.js';
import { CONFIG, type AppConfig } from '../config.js';
import { Prisma, type ProductImage } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';
import {
  CONTENT_TYPE,
  EXTENSION,
  InvalidImageError,
  type ProcessedImage,
  processImage,
} from './images.js';
import {
  type createProductSchema,
  imagePaths,
  type ProductWithImages,
  type updateProductSchema,
  withImages,
} from './products.schemas.js';

export const MAX_IMAGES_PER_PRODUCT = 4;

/** Lo que se usa del archivo que entrega multer. */
export interface UploadedImage {
  originalname: string;
  buffer: Buffer;
}

const notFound = () => new ApiError(404, 'Producto no encontrado');

/** `badge` se guarda en dos columnas. Si no vino, no se toca ninguna. */
const badgeColumns = (badge: z.output<typeof createProductSchema>['badge']) =>
  badge === undefined
    ? {}
    : { badgeLabel: badge?.label ?? null, badgeVariant: badge?.variant ?? null };

@Injectable()
export class ProductsService implements OnModuleInit {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /** Si la carpeta de fotos no se puede crear, que se vea en el log al
   * arrancar; la tienda abre igual. */
  async onModuleInit(): Promise<void> {
    await mkdir(join(this.config.uploadsDir, 'products'), { recursive: true }).catch(
      (error: unknown) => this.logger.error('No se pudo crear la carpeta de fotos', error),
    );
  }

  /** El catálogo público solo lleva los activos; el admin pide también los pausados. */
  list({ includeInactive = false } = {}): Promise<ProductWithImages[]> {
    return this.prisma.product.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: withImages,
      orderBy: { id: 'asc' },
    });
  }

  async getActive(id: number): Promise<ProductWithImages> {
    const product = await this.prisma.product.findFirst({
      where: { id, isActive: true },
      include: withImages,
    });
    if (!product) throw notFound();
    return product;
  }

  create({ badge, ...data }: z.output<typeof createProductSchema>): Promise<ProductWithImages> {
    return this.prisma.product.create({
      data: { ...data, ...badgeColumns(badge) },
      include: withImages,
    });
  }

  async update(
    id: number,
    { badge, ...data }: z.output<typeof updateProductSchema>,
  ): Promise<ProductWithImages> {
    try {
      return await this.prisma.product.update({
        where: { id },
        data: { ...data, ...badgeColumns(badge) },
        include: withImages,
      });
    } catch (error) {
      const missing =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
      throw missing ? notFound() : error;
    }
  }

  /** Soft delete: los pedidos viejos siguen mostrando el producto y su foto. */
  pause(id: number): Promise<ProductWithImages> {
    return this.update(id, { isActive: false });
  }

  /** Todo o nada: si una foto no pasa, no se guarda ninguna de la tanda. */
  async addImages(productId: number, files: UploadedImage[]): Promise<ProductImage[]> {
    const { images } = await this.withGallery(productId);
    if (!files.length) throw new ApiError(400, 'No se recibió ninguna imagen.');
    if (images.length + files.length > MAX_IMAGES_PER_PRODUCT) {
      throw new ApiError(
        400,
        `Un producto admite hasta ${MAX_IMAGES_PER_PRODUCT} imágenes ` +
          `(ya tiene ${images.length}, se intentaron subir ${files.length}).`,
      );
    }

    // De a una: en paralelo, cuatro fotos de celular son mucha memoria junta.
    const processed: ProcessedImage[] = [];
    for (const file of files) {
      try {
        processed.push(await processImage(file.buffer, file.originalname));
      } catch (error) {
        throw error instanceof InvalidImageError ? new ApiError(400, error.message) : error;
      }
    }

    // Después de la última, no `images.length`: si se borró una, esa cantidad
    // repetiría una posición.
    const firstPosition = (images.at(-1)?.position ?? -1) + 1;
    const rows = processed.map(({ width, height }, index) => {
      const id = randomUUID();
      return {
        id,
        productId,
        filename: `${id}${EXTENSION}`,
        thumbFilename: `${id}-thumb${EXTENSION}`,
        contentType: CONTENT_TYPE,
        width,
        height,
        position: firstPosition + index,
      };
    });

    const dir = this.imageDir(productId);
    try {
      await mkdir(dir, { recursive: true });
      for (const [index, row] of rows.entries()) {
        await writeFile(join(dir, row.filename), processed[index]!.full);
        await writeFile(join(dir, row.thumbFilename), processed[index]!.thumb);
      }
      return await this.prisma.$transaction(
        rows.map((data) => this.prisma.productImage.create({ data })),
      );
    } catch (error) {
      // Que no queden archivos sueltos que nadie referencia.
      await this.removeFiles(productId, rows);
      throw error;
    }
  }

  /** `imageIds` tiene que ser exactamente la galería del producto. */
  async reorderImages(productId: number, imageIds: string[]): Promise<ProductWithImages> {
    const { images } = await this.withGallery(productId);
    const requested = new Set(imageIds);
    if (
      imageIds.length !== images.length ||
      requested.size !== images.length ||
      !images.every((image) => requested.has(image.id))
    ) {
      throw new ApiError(
        400,
        'El orden tiene que incluir todas las imágenes del producto, una vez cada una.',
      );
    }
    await this.prisma.$transaction(
      imageIds.map((id, position) =>
        this.prisma.productImage.update({ where: { id }, data: { position } }),
      ),
    );
    return this.withGallery(productId);
  }

  async deleteImage(productId: number, imageId: string): Promise<void> {
    const image = await this.prisma.productImage.findFirst({ where: { id: imageId, productId } });
    if (!image) throw new ApiError(404, 'Imagen no encontrada');

    // Si un pedido la muestra, sale de la galería pero los archivos quedan.
    const { full, thumb } = imagePaths(image);
    const inOrder = await this.prisma.orderItem.findFirst({
      where: { productImage: { in: [full, thumb] } },
      select: { id: true },
    });
    await this.prisma.productImage.delete({ where: { id: image.id } });
    if (!inOrder) await this.removeFiles(productId, [image]);
  }

  /** Incluye los pausados: es para el admin. */
  private async withGallery(id: number): Promise<ProductWithImages> {
    const product = await this.prisma.product.findUnique({ where: { id }, include: withImages });
    if (!product) throw notFound();
    return product;
  }

  private imageDir(productId: number): string {
    return join(this.config.uploadsDir, 'products', String(productId));
  }

  /** No rechaza: un archivo que no se pudo borrar solo ocupa lugar. */
  private async removeFiles(
    productId: number,
    images: Pick<ProductImage, 'filename' | 'thumbFilename'>[],
  ): Promise<void> {
    const names = images.flatMap((image) => [image.filename, image.thumbFilename ?? image.filename]);
    for (const name of new Set(names)) {
      await rm(join(this.imageDir(productId), name), { force: true }).catch((error: unknown) =>
        this.logger.warn(`No se pudo borrar la foto ${name}`, error),
      );
    }
  }
}
