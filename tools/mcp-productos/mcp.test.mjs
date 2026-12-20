/** El MCP de punta a punta contra la API real. Correr con `npm run test:mcp`. */
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import sharp from 'sharp';

import { startApp } from '../../api/test/setup.mjs';

const { app, origin, prisma, sessionFor, clean } = await startApp();
const dir = await mkdtemp(join(tmpdir(), 'vaconyapa-mcp-'));
process.env.VACONYAPA_SESSION = join(dir, 'config', 'session.json');
const { saveSession, storeOrigin } = await import('./session.mjs');

const client = new Client({ name: 'test', version: '0' });
let admin;
const photo = join(dir, 'vela ñandú.png');

before(async () => {
  await clean();
  admin = await sessionFor('admin');
  await sharp({ create: { width: 60, height: 40, channels: 3, background: '#c33' } }).toFile(photo);
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [new URL('./server.mjs', import.meta.url).pathname],
      env: { ...process.env },
    }),
  );
});
beforeEach(async () => {
  await prisma.product.deleteMany();
  await saveSession({ origin, token: admin });
});
after(async () => {
  await client.close();
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

const call = async (name, args = {}) => {
  const { isError = false, content } = await client.callTool({ name, arguments: args });
  return { isError, text: content[0].text, json: isError ? null : JSON.parse(content[0].text) };
};
const VELA = { name: 'Vela', description: 'De soja', category: 'Deco', price: 1500.5, stock: 5 };

test('crea el producto con fotos y lo muestra en el catálogo', async () => {
  const created = await call('crear_producto', { ...VELA, photos: [photo, photo] });
  assert.equal(created.isError, false, created.text);
  assert.equal(created.json.photos, 2);
  assert.equal(created.json.isActive, true);
  const { json } = await call('ver_catalogo');
  assert.equal(json.tienda, origin);
  assert.deepEqual(json.productos, [created.json]);
  assert.equal(await prisma.productImage.count(), 2);
});

test('`paused` lo crea sin publicarlo y editar lo publica sin tocar el resto', async () => {
  const { json } = await call('crear_producto', { ...VELA, paused: true, photos: [photo] });
  assert.equal(json.isActive, false);
  assert.equal(json.photos, 1);
  const edited = await call('editar_producto', { id: json.id, isActive: true, price: 2000 });
  assert.deepEqual(edited.json, { ...json, isActive: true, price: 2000 });
});

test('no duplica un nombre que ya existe, ni pausado', async () => {
  await call('crear_producto', { ...VELA, paused: true });
  const again = await call('crear_producto', { ...VELA, name: ' VELA ' });
  assert.match(again.text, /Ya existe "Vela"/);
  assert.equal(await prisma.product.count(), 1);
});

test('una foto que no sirve frena antes de crear el producto', async () => {
  const bad = [join(dir, 'no-existe.jpg'), join(dir, 'config', 'session.json'), 'relativa.jpg'];
  for (const path of bad) {
    assert.equal((await call('crear_producto', { ...VELA, photos: [photo, path] })).isError, true);
  }
  assert.equal(await prisma.product.count(), 0);
});

test('si la API rechaza la foto, avisa que el producto ya quedó creado', async () => {
  const fake = join(dir, 'rota.png');
  await writeFile(fake, 'esto no es una foto');
  const result = await call('crear_producto', { ...VELA, photos: [fake] });
  const { id } = await prisma.product.findFirstOrThrow();
  assert.match(result.text, new RegExp(`se creó \\(id ${id}, publicado\\).*No lo crees de nuevo`));
  assert.equal((await call('agregar_fotos', { id, photos: [photo] })).json.added, 1);
});

test('respeta el máximo de fotos y los límites de los datos', async () => {
  const { json } = await call('crear_producto', { ...VELA, photos: [photo, photo, photo] });
  assert.match(
    (await call('agregar_fotos', { id: json.id, photos: [photo, photo] })).text,
    /hasta 4/,
  );
  assert.match((await call('editar_producto', { id: json.id, price: 10.123 })).text, /2 decimales/);
  assert.equal((await call('editar_producto', { id: json.id, price: -1 })).isError, true);
  assert.match((await call('editar_producto', { id: json.id })).text, /ningún cambio/);
});

test('sin sesión, vencida o de un cliente, no hace nada y explica cómo seguir', async () => {
  await saveSession({ origin, token: 'vencido' });
  assert.match((await call('crear_producto', VELA)).text, /venció.*run login/);
  await saveSession({ origin, token: await sessionFor('customer') });
  assert.equal((await call('crear_producto', VELA)).isError, true);
  await rm(process.env.VACONYAPA_SESSION);
  assert.match((await call('ver_catalogo')).text, /No hay una sesión.*run login/);
  assert.equal(await prisma.product.count(), 0);
});

test('la sesión solo la lee el usuario y la dirección tiene que ser segura', async () => {
  assert.equal((await stat(process.env.VACONYAPA_SESSION)).mode & 0o777, 0o600);
  assert.equal(storeOrigin('https://vaconyapa.com.ar/admin'), 'https://vaconyapa.com.ar');
  assert.throws(() => storeOrigin('http://vaconyapa.com.ar'), /https/);
  assert.throws(() => storeOrigin('http://localhost.evil.com'), /https/);
});
