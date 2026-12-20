/**
 * MCP (stdio) para cargar productos en la tienda a través de su API, con la
 * sesión de admin que guardó `login.mjs`. No borra nada: un producto se pausa.
 * En stdout solo va el protocolo: nada de `console.log`.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { photosForm } from './photos.mjs';
import { LOGIN_HINT, readSession } from './session.mjs';

/** El `detail` de la API: un texto, o la lista de campos inválidos (422). */
function errorDetail(status, body) {
  const detail = body?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map(({ loc, msg }) => `${(loc ?? []).slice(1).join('.')}: ${msg}`).join('; ');
  }
  return `La tienda respondió ${status}`;
}

async function api(method, path, body) {
  const { origin, token } = await readSession();
  const isForm = body instanceof FormData;
  const res = await fetch(`${origin}/api/v1${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body && !isForm ? { 'content-type': 'application/json' } : {}),
    },
    body: isForm ? body : body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(120_000),
  }).catch((error) => {
    throw new Error(`No se pudo conectar con ${origin} (${error.cause?.code ?? error.message})`);
  });
  const json = await res.json().catch(() => null);
  if (res.status === 401) throw new Error(`La sesión venció. ${LOGIN_HINT}`);
  if (!res.ok) throw new Error(errorDetail(res.status, json));
  if (json === null) throw new Error(`${origin} no respondió como la tienda.`);
  return json;
}

const summary = (product, origin) => ({
  id: product.id,
  name: product.name,
  description: product.description,
  category: product.category,
  price: product.price,
  originalPrice: product.originalPrice,
  stock: product.stock,
  badge: product.badge,
  isActive: product.isActive,
  photos: product.images.length,
  url: `${origin}/productos/${product.id}`,
});

const reply = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });

/** Devuelve solo las fotos nuevas. */
const uploadPhotos = (id, form) => api('POST', `/products/${id}/images`, form);

const fields = {
  name: z.string().trim().min(1).max(255),
  description: z.string().max(10_000),
  category: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('Usar una que ya exista en la tienda (ver_catalogo), escrita igual, si corresponde'),
  price: z.number().positive().describe('Precio de venta en pesos'),
  originalPrice: z
    .number()
    .positive()
    .nullable()
    .describe('Precio anterior, que se muestra tachado. Solo si la persona lo indicó'),
  stock: z.number().int().min(0),
  badge: z
    .object({
      label: z.string().min(1).max(50),
      variant: z.enum(['sale', 'new', 'out-of-stock', 'featured', 'neutral']),
    })
    .nullable()
    .describe('Etiqueta sobre la foto, por ejemplo "Nuevo"'),
};
const photos = z
  .array(z.string())
  .min(1)
  .max(4)
  .describe('Rutas completas de las fotos en esta computadora. La primera es la portada');
const id = z.number().int().positive();

const server = new McpServer(
  { name: 'vaconyapa-productos', version: '0.1.0' },
  {
    instructions:
      'Carga productos en la tienda VACONYAPA real: lo que se publica lo ven los clientes. ' +
      'No inventar precio, stock ni características: si falta un dato, preguntarlo. Antes de ' +
      'crear o cambiar productos, mostrarle a la persona la lista completa (nombre, categoría, ' +
      'precio, stock, fotos) y esperar su visto bueno. La contraseña no se pide nunca por chat.',
  },
);

server.registerTool(
  'ver_catalogo',
  {
    title: 'Ver catálogo',
    description: 'Lista los productos de la tienda, incluidos los pausados, y dice en qué tienda.',
    annotations: { readOnlyHint: true },
  },
  async () => {
    const { origin } = await readSession();
    const products = await api('GET', '/products/all');
    return reply({ tienda: origin, productos: products.map((p) => summary(p, origin)) });
  },
);

server.registerTool(
  'crear_producto',
  {
    title: 'Crear producto',
    description:
      'Crea un producto con sus fotos. Queda publicado, salvo con `paused`. Rechaza un nombre ' +
      'que ya exista, para no duplicar al reintentar.',
    inputSchema: {
      ...fields,
      originalPrice: fields.originalPrice.optional(),
      badge: fields.badge.optional(),
      photos: photos.optional(),
      paused: z.boolean().default(false).describe('Dejarlo pausado, sin que lo vean los clientes'),
    },
    annotations: { destructiveHint: false, idempotentHint: false },
  },
  async ({ photos: paths, paused, ...data }) => {
    const { origin } = await readSession();
    const form = paths && (await photosForm(paths));
    const key = (name) => name.trim().toLocaleLowerCase('es');
    const existing = (await api('GET', '/products/all')).find(
      (product) => key(product.name) === key(data.name),
    );
    if (existing) {
      throw new Error(`Ya existe "${existing.name}" (id ${existing.id}): usá editar_producto.`);
    }

    let product = await api('POST', '/products', data);
    try {
      if (paused) product = await api('PATCH', `/products/${product.id}`, { isActive: false });
      if (form) product = { ...product, images: await uploadPhotos(product.id, form) };
    } catch (error) {
      const state = product.isActive ? 'publicado' : 'pausado';
      throw new Error(
        `El producto se creó (id ${product.id}, ${state}) pero quedó incompleto: ` +
          `${error.message}. No lo crees de nuevo: seguí con agregar_fotos o editar_producto.`,
      );
    }
    return reply(summary(product, origin));
  },
);

server.registerTool(
  'editar_producto',
  {
    title: 'Editar producto',
    description:
      'Cambia solo los datos que se manden; el resto queda como estaba. `isActive: false` lo ' +
      'pausa (deja de verse en la tienda) y `true` lo vuelve a publicar.',
    inputSchema: { id, ...z.object({ ...fields, isActive: z.boolean() }).partial().shape },
    annotations: { destructiveHint: true, idempotentHint: true },
  },
  async ({ id: productId, ...changes }) => {
    if (!Object.keys(changes).length) throw new Error('No hay ningún cambio para guardar.');
    const { origin } = await readSession();
    return reply(summary(await api('PATCH', `/products/${productId}`, changes), origin));
  },
);

server.registerTool(
  'agregar_fotos',
  {
    title: 'Agregar fotos',
    description:
      'Suma fotos a un producto, después de las que tenga (máximo 4 en total). Para borrar o ' +
      'reordenar, la persona usa el panel de la tienda.',
    inputSchema: { id, photos },
    annotations: { destructiveHint: false, idempotentHint: false },
  },
  async ({ id: productId, photos: paths }) => {
    const { origin } = await readSession();
    const images = await uploadPhotos(productId, await photosForm(paths));
    return reply({ id: productId, added: images.length, url: `${origin}/productos/${productId}` });
  },
);

await server.connect(new StdioServerTransport());
