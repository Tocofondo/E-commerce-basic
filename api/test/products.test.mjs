import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import sharp from 'sharp';

import { startApp, uploadsDir } from './setup.mjs';

const { app, origin, prisma, request, sessionFor, clean } = await startApp();
let admin;
let customer;
before(async () => {
  await clean();
  [admin, customer] = [await sessionFor('admin'), await sessionFor('customer')];
});
beforeEach(async () => {
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
});
after(() => app.close());

const BADGE = { label: 'Oferta', variant: 'sale' };
const create = (data = {}, token = admin) =>
  request('POST', '/products', {
    token,
    body: { name: 'Vela', category: 'Deco', price: 1500, stock: 5, ...data },
  });
const newProduct = async (data) => (await create(data)).json;
const patch = (id, body) => request('PATCH', `/products/${id}`, { token: admin, body });
const getOne = (id) => request('GET', `/products/${id}`);

const photo = ({ width = 60, height = 40, format = 'png' } = {}) =>
  sharp({ create: { width, height, channels: 3, background: '#c33' } })
    .toFormat(format)
    .toBuffer();
const upload = async (id, contents, { token = admin, names = [] } = {}) => {
  const files = new FormData();
  for (const [i, content] of (contents ?? [await photo()]).entries()) {
    files.append('files', new Blob([content], { type: 'image/png' }), names[i] ?? 'foto.png');
  }
  return request('POST', `/products/${id}/images`, { token, files });
};
const uploadOne = async (id, content) => (await upload(id, content && [content])).json[0];
const filesOf = (id) => {
  const dir = join(uploadsDir, 'products', String(id));
  return existsSync(dir) ? readdirSync(dir) : [];
};
const download = async (url) => {
  const res = await fetch(origin + url);
  assert.equal(res.status, 200);
  return { headers: res.headers, content: Buffer.from(await res.arrayBuffer()) };
};

test('el catálogo público lleva los montos como números', async () => {
  const created = await create({ price: 18999.99, originalPrice: 24999 });
  assert.equal(created.status, 201);
  const { json } = await request('GET', '/products');
  assert.deepEqual(json, [created.json]);
  const { id, ...rest } = json[0];
  assert.ok(id > 0);
  assert.deepEqual(rest, {
    name: 'Vela',
    description: '',
    category: 'Deco',
    price: 18999.99,
    originalPrice: 24999,
    stock: 5,
    inStock: true,
    rating: null,
    reviewCount: null,
    badge: null,
    isActive: true,
    images: [],
    image: '',
    thumb: '',
  });
});

test('rechaza datos inválidos', async () => {
  for (const data of [
    { price: 10.123 },
    { price: -1 },
    { stock: -1 },
    { stock: 1.5 },
    { stock: 3_000_000_000 },
    { name: '' },
    { badge: { label: 'X', variant: 'inventado' } },
  ]) {
    assert.equal((await create(data)).status, 422, JSON.stringify(data));
  }
  assert.equal((await create({ price: 9_999_999_999.99 })).status, 201);
});

test('solo el admin administra', async () => {
  const { id } = await newProduct();
  const body = { imageIds: ['00000000-0000-4000-8000-000000000000'] };
  for (const token of [customer, '']) {
    const expected = token ? 403 : 401;
    const results = [
      await create({}, token),
      await upload(id, undefined, { token }),
      await request('GET', '/products/all', { token }),
      await request('PATCH', `/products/${id}`, { token, body: { stock: 0 } }),
      await request('DELETE', `/products/${id}`, { token }),
      await request('PUT', `/products/${id}/images/order`, { token, body }),
      await request('DELETE', `/products/${id}/images/${body.imageIds[0]}`, { token }),
    ];
    assert.deepEqual(results.map((r) => r.status), results.map(() => expected));
  }
  assert.equal((await getOne(id)).json.stock, 5);
});

test('editar toca solo lo que viene; null borra lo opcional', async () => {
  const { id } = await newProduct({ badge: BADGE, rating: 4.5, originalPrice: 2000 });
  const edited = (await patch(id, { stock: 0 })).json;
  assert.deepEqual([edited.stock, edited.inStock], [0, false]);
  assert.deepEqual([edited.badge, edited.rating, edited.originalPrice], [BADGE, 4.5, 2000]);

  const cleared = (await patch(id, { badge: null, originalPrice: null })).json;
  assert.deepEqual([cleared.badge, cleared.originalPrice, cleared.rating], [null, null, 4.5]);
  assert.equal((await patch(id, { name: null })).status, 422);
});

test('pausar lo saca de la tienda y se puede reactivar', async () => {
  const { id } = await newProduct();
  const paused = await request('DELETE', `/products/${id}`, { token: admin });
  assert.deepEqual([paused.status, paused.json.isActive], [200, false]);
  assert.deepEqual((await request('GET', '/products')).json, []);
  assert.equal((await getOne(id)).status, 404);
  const all = await request('GET', '/products/all', { token: admin });
  assert.deepEqual(all.json.map((p) => p.id), [id]);
  assert.equal((await patch(id, { isActive: true })).json.isActive, true);
  assert.equal((await getOne(id)).status, 200);
});

test('un producto que no existe es 404', async () => {
  for (const id of ['999999', '0', '99999999999', 'abc']) {
    assert.equal((await getOne(id)).status, 404);
    assert.equal((await patch(id, { stock: 1 })).status, 404);
    assert.equal((await upload(id)).status, 404);
  }
});

test('una foto queda en WEBP con miniatura y se cachea para siempre', async () => {
  const { id } = await newProduct();
  const res = await upload(id, [await photo({ width: 3000, height: 1500, format: 'jpeg' })]);
  assert.equal(res.status, 201);
  const [image] = res.json;
  assert.deepEqual([image.width, image.height, image.position], [1600, 800, 0]);
  assert.match(image.url, new RegExp(`^/static/products/${id}/[0-9a-f-]{36}\\.webp$`));

  const full = await download(image.url);
  assert.match(full.headers.get('cache-control'), /immutable/);
  const fullInfo = await sharp(full.content).metadata();
  assert.deepEqual([fullInfo.format, fullInfo.width, fullInfo.height], ['webp', 1600, 800]);
  const thumbInfo = await sharp((await download(image.thumbUrl)).content).metadata();
  assert.deepEqual([thumbInfo.width, thumbInfo.height], [640, 320]);

  const product = (await getOne(id)).json;
  assert.deepEqual([product.image, product.thumb], [image.url, image.thumbUrl]);
  assert.deepEqual(product.images, [image]);
});

test('acepta GIF y WEBP, y no agranda las fotos chicas', async () => {
  const { id } = await newProduct();
  for (const format of ['gif', 'webp']) {
    const image = await uploadOne(id, await photo({ width: 300, height: 200, format }));
    assert.deepEqual([image.width, image.height], [300, 200]);
  }
});

test('aplica la rotación del celular y borra los metadatos', async () => {
  const { id } = await newProduct();
  const content = await sharp(await photo({ width: 400, height: 200 }))
    .withMetadata({ orientation: 6 })
    .withExifMerge({ IFD0: { Make: 'MarcaDeCelular' } })
    .jpeg()
    .toBuffer();
  assert.ok(content.includes('MarcaDeCelular'));
  const image = await uploadOne(id, content);
  assert.deepEqual([image.width, image.height], [200, 400]);
  const stored = (await download(image.url)).content;
  assert.equal((await sharp(stored).metadata()).exif, undefined);
  assert.ok(!stored.includes('MarcaDeCelular'));
});

test('rechaza lo que no es una foto y no deja archivos', async () => {
  const { id } = await newProduct();
  const good = await photo({ width: 400, height: 400, format: 'jpeg' });
  const bad = {
    php: Buffer.from('<?php echo 1; ?>'),
    pdf: Buffer.from('%PDF-1.4'),
    svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
    encabezado: Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(32)]),
    cortada: good.subarray(0, good.length / 2),
    vacia: Buffer.alloc(0),
  };
  for (const [name, content] of Object.entries(bad)) {
    const res = await upload(id, [good, content], { names: ['buena.jpg', `${name} ñandú.png`] });
    assert.equal(res.status, 400, name);
    assert.ok(res.json.detail.includes(`${name} ñandú.png`), res.json.detail);
  }
  assert.deepEqual((await getOne(id)).json.images, []);
  assert.deepEqual(filesOf(id), []);
});

test('rechaza archivos enormes y más fotos de las permitidas', async () => {
  const { id } = await newProduct();
  const huge = await upload(id, [Buffer.alloc(15 * 1024 * 1024 + 1)]);
  assert.deepEqual([huge.status, huge.json.detail], [413, 'El archivo es demasiado grande.']);
  const content = await photo();
  assert.equal((await upload(id, [content, content, content])).status, 201);
  const extra = await upload(id, [content, content]);
  assert.equal(extra.status, 400);
  assert.match(extra.json.detail, /hasta 4 imágenes/);
  assert.equal((await upload(id, [])).status, 400);
});

test('reordenar cambia la portada y exige la galería completa', async () => {
  const { id } = await newProduct();
  const content = await photo();
  const [a, b, c] = (await upload(id, [content, content, content])).json;
  const reorder = (imageIds) =>
    request('PUT', `/products/${id}/images/order`, { token: admin, body: { imageIds } });

  const res = await reorder([c.id, a.id, b.id]);
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.images.map((i) => [i.id, i.position]), [[c.id, 0], [a.id, 1], [b.id, 2]]);
  assert.equal(res.json.image, c.url);
  for (const ids of [[a.id], [a.id, a.id, b.id]]) assert.equal((await reorder(ids)).status, 400);
});

test('borrar una foto borra sus archivos y la siguiente no repite posición', async () => {
  const { id } = await newProduct();
  const [first, second] = [await uploadOne(id), await uploadOne(id)];
  const remove = (productId) =>
    request('DELETE', `/products/${productId}/images/${first.id}`, { token: admin });
  assert.equal((await remove((await newProduct()).id)).status, 404);
  assert.equal((await remove(id)).status, 204);
  assert.equal((await remove(id)).status, 404);
  assert.equal(filesOf(id).length, 2);
  assert.ok((await uploadOne(id)).position > second.position);
});

test('borrar una foto que está en un pedido conserva los archivos', async () => {
  const { id } = await newProduct();
  const image = await uploadOne(id);
  await prisma.order.create({
    data: {
      customerEmail: 'a@ejemplo.com',
      subtotal: 1,
      total: 1,
      discounts: [],
      shippingFullName: 'A',
      shippingAddress: 'B',
      shippingCity: 'C',
      shippingPostalCode: '2000',
      items: {
        create: { productId: id, productName: 'Vela', productImage: image.thumbUrl, unitPrice: 1, qty: 1 },
      },
    },
  });
  const res = await request('DELETE', `/products/${id}/images/${image.id}`, { token: admin });
  assert.equal(res.status, 204);
  assert.equal(filesOf(id).length, 2);
});
