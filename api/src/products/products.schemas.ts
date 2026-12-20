import { z } from 'zod';

import { MAX_INT } from '../common/id.js';
import { money } from '../common/money.js';
import type { Prisma, ProductImage } from '../generated/prisma/client.js';

const count = z.number().int().min(0).max(MAX_INT);

const fields = {
  name: z.string().min(1).max(255),
  description: z.string().max(10_000),
  category: z.string().min(1).max(100),
  price: money,
  originalPrice: money.nullable(),
  stock: count,
  rating: z.number().min(0).max(5).nullable(),
  reviewCount: count.nullable(),
  badge: z
    .object({
      label: z.string().max(50),
      variant: z.enum(['sale', 'new', 'out-of-stock', 'featured', 'neutral']),
    })
    .nullable(),
};

export const createProductSchema = z.object({
  ...fields,
  description: fields.description.default(''),
  originalPrice: fields.originalPrice.optional(),
  rating: fields.rating.optional(),
  reviewCount: fields.reviewCount.optional(),
  badge: fields.badge.optional(),
});

/** Parcial: lo que no viene queda como estaba y un `null` explícito lo borra
 * (solo en los campos que lo admiten). `isActive: true` reactiva un pausado. */
export const updateProductSchema = z.object({ ...fields, isActive: z.boolean() }).partial();

/** Todos los ids de la galería, en el orden nuevo. El primero es la portada. */
export const imageOrderSchema = z.object({ imageIds: z.array(z.uuid()).min(1) });

// --- Respuestas: calzan con la interfaz `Product` del frontend ---

/**
 * Rutas relativas: la app sirve la tienda y las fotos desde el mismo dominio.
 * `thumb` es la que se guarda en los pedidos. Las fotos viejas pueden no tener
 * miniatura.
 */
export const imagePaths = (
  image: Pick<ProductImage, 'productId' | 'filename' | 'thumbFilename'>,
) => {
  const dir = `/static/products/${image.productId}`;
  return {
    full: `${dir}/${image.filename}`,
    thumb: `${dir}/${image.thumbFilename ?? image.filename}`,
  };
};

export const imageRead = (image: ProductImage) => {
  const { full, thumb } = imagePaths(image);
  const { id, width, height, position } = image;
  return { id, url: full, thumbUrl: thumb, width, height, position };
};

/** Lo que hay que traer de la base para armar un `productRead`. */
export const withImages = {
  images: { orderBy: { position: 'asc' } },
} satisfies Prisma.ProductInclude;

export type ProductWithImages = Prisma.ProductGetPayload<{ include: typeof withImages }>;

export const productRead = (product: ProductWithImages) => {
  const images = product.images.map(imageRead);
  const { badgeLabel: label, badgeVariant: variant } = product;
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    category: product.category,
    price: product.price.toNumber(),
    originalPrice: product.originalPrice?.toNumber() ?? null,
    stock: product.stock,
    inStock: product.stock > 0,
    rating: product.rating,
    reviewCount: product.reviewCount,
    badge: label && variant ? { label, variant } : null,
    isActive: product.isActive,
    images,
    image: images[0]?.url ?? '',
    thumb: images[0]?.thumbUrl ?? '',
  };
};
