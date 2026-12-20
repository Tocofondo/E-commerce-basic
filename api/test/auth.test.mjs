import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { SignJWT } from 'jose';

import { createToken, passwordFingerprint } from '../../dist/auth/security.js';
import { PASSWORD, startApp } from './setup.mjs';

const { app, prisma, sentEmails, request, register, login, tokenFor, clean } = await startApp();
const secret = process.env.SECRET_KEY;
beforeEach(clean);
after(() => app.close());

const me = (token) => request('GET', '/auth/me', { token });
const findUser = () => prisma.user.findUnique({ where: { email: 'cliente@ejemplo.com' } });
const resetToken = async () => {
  const user = await findUser();
  const claims = { email: user.email, fingerprint: passwordFingerprint(user.hashedPassword) };
  return createToken('password_reset', claims, secret);
};

test('registro, login y /me', async () => {
  const res = await register({ email: ' Nuevo@Ejemplo.Com', phone: '+54 9 341 555-1234' });
  assert.equal(res.status, 201);
  assert.equal(res.json.email, 'nuevo@ejemplo.com');
  assert.equal(res.json.phone, '5493415551234');
  assert.match(res.json.referral_code, /^[2-9A-HJ-NP-Z]{8}$/);
  assert.ok(!JSON.stringify(res.json).includes('scrypt'));

  const session = await login('NUEVO@ejemplo.com');
  assert.equal(session.status, 200);
  assert.equal(session.json.token_type, 'bearer');
  const current = await me(session.json.access_token);
  assert.equal(current.status, 200);
  assert.equal(current.json.role, 'customer');
});

test('el registro ignora el rol', async () => {
  assert.equal((await register({ role: 'admin' })).json.role, 'customer');
});

test('email repetido es 409, también con registros simultáneos', async () => {
  const results = await Promise.all([register(), register({ email: 'CLIENTE@ejemplo.com' })]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
});

test('datos inválidos son 422 con el formato que espera el frontend', async () => {
  const phone = await register({ phone: '123' });
  assert.equal(phone.status, 422);
  assert.match(phone.json.detail[0].msg, /^Value error, .*celular argentino/);
  assert.equal((await register({ password: 'corta' })).status, 422);
  assert.equal((await register({ email: 'no-es-email' })).status, 422);
  const broken = await request('POST', '/auth/register', {
    headers: { 'content-type': 'application/json' },
    form: { a: '{' },
  });
  assert.equal(broken.status, 400);
});

test('guarda quién lo invitó e ignora códigos inexistentes', async () => {
  const { json: referrer } = await register({ email: 'a@ejemplo.com' });
  await register({ referral_code: referrer.referral_code.toLowerCase() });
  assert.equal((await findUser()).referredById, referrer.id);
  assert.equal((await register({ email: 'b@ejemplo.com', referral_code: 'NOEXISTE' })).status, 201);
});

test('login rechazado: contraseña mal, email inexistente o cuenta inactiva', async () => {
  await register();
  assert.equal((await login(undefined, 'otra-clave-123')).status, 401);
  assert.equal((await login('nadie@ejemplo.com')).status, 401);
  await prisma.user.updateMany({ data: { isActive: false } });
  assert.equal((await login()).status, 401);
});

test('sin token, con uno inventado o firmado con otra clave es 401', async () => {
  await register();
  const user = await findUser();
  const claims = { email: user.email, fingerprint: passwordFingerprint(user.hashedPassword) };
  assert.equal((await me()).status, 401);
  assert.equal((await me('inventado')).status, 401);
  assert.equal((await me(await createToken('access', claims, 'x'.repeat(32)))).status, 401);
  assert.equal((await me(await createToken('access', claims, secret))).status, 200);
});

test('el link de reseteo sirve una sola vez', async () => {
  await register();
  const body = { token: await resetToken(), new_password: 'clave-nueva-456' };
  assert.equal((await request('POST', '/auth/reset-password', { body })).status, 200);
  assert.equal((await login(undefined, 'clave-nueva-456')).status, 200);
  assert.equal((await login()).status, 401);
  assert.equal((await request('POST', '/auth/reset-password', { body })).status, 400);
});

test('un token de reseteo vencido no sirve', async () => {
  await register();
  const user = await findUser();
  const expired = await new SignJWT({
    pwd: passwordFingerprint(user.hashedPassword),
    scope: 'password_reset',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.email)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
    .sign(new TextEncoder().encode(secret));
  const body = { token: expired, new_password: 'clave-nueva-456' };
  assert.equal((await request('POST', '/auth/reset-password', { body })).status, 400);
});

test('un token de sesión no resetea la contraseña, ni al revés', async () => {
  await register();
  const body = { token: await tokenFor(), new_password: 'clave-nueva-456' };
  assert.equal((await request('POST', '/auth/reset-password', { body })).status, 400);
  assert.equal((await me(await resetToken())).status, 401);
});

test('olvidé mi contraseña responde igual exista o no, y solo escribe si existe', async () => {
  await register();
  const ask = (email) => request('POST', '/auth/forgot-password', { body: { email } });
  const unknown = await ask('nadie@ejemplo.com');
  const known = await ask('Cliente@ejemplo.com');
  assert.deepEqual([known.status, known.json], [unknown.status, unknown.json]);
  for (let i = 0; i < 50 && !sentEmails.length; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'cliente@ejemplo.com');
  const token = /https:\/\/tienda\.test\/reset-password\?token=(\S+)/.exec(sentEmails[0].text)[1];
  const body = { token, new_password: 'clave-nueva-456' };
  assert.equal((await request('POST', '/auth/reset-password', { body })).status, 200);
});

test('editar el perfil toca solo lo que viene', async () => {
  await register({ full_name: 'Nombre' });
  const token = await tokenFor();
  const patch = (body) => request('PATCH', '/auth/me', { token, body });
  const phone = await patch({ phone: '011 15 5555-1234' });
  assert.deepEqual([phone.json.full_name, phone.json.phone], ['Nombre', '5491155551234']);
  const cleared = await patch({ full_name: null, phone: null });
  assert.deepEqual([cleared.json.full_name, cleared.json.phone], [null, '5491155551234']);
});

test('cambiar la contraseña cierra las otras sesiones', async () => {
  await register();
  const token = await tokenFor();
  const change = (current_password) =>
    request('POST', '/auth/change-password', {
      token,
      body: { current_password, new_password: 'clave-nueva-456' },
    });
  assert.equal((await change('no-es-esta')).status, 400);
  const res = await change(PASSWORD);
  assert.equal(res.status, 200);
  assert.equal((await me(token)).status, 401);
  assert.equal((await me(res.json.access_token)).status, 200);
});
