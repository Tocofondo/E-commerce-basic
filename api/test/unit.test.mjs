import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeArPhone } from '../../dist/common/phone.js';
import { RateLimiter } from '../../dist/common/rate-limit.js';

test('normaliza los formatos comunes de teléfono', () => {
  const cases = {
    '+54 9 341 555-1234': '5493415551234',
    '0341 15 555-1234': '5493415551234',
    '3415551234': '5493415551234',
    '5493415551234': '5493415551234',
    '(011) 15-5555-1234': '5491155551234',
    '+54 11 5555 1234': '5491155551234',
    '03541 15 412345': '5493541412345',
    '0054 9 341 555 1234': '5493415551234',
  };
  for (const [raw, expected] of Object.entries(cases)) assert.equal(normalizeArPhone(raw), expected);
  for (const raw of ['', '123', '15-555-1234', '341 555 12345 678']) {
    assert.equal(normalizeArPhone(raw), null);
  }
});

test('el límite de intentos corta por clave y vuelve a dejar pasar', (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const limiter = new RateLimiter({ rateLimitEnabled: true });
  const limit = [2, 60];
  limiter.hit('a', limit);
  limiter.hit('a', limit);
  assert.throws(
    () => limiter.hit('a', limit),
    (error) => error.getStatus() === 429 && error.headers['Retry-After'] === '60',
  );
  limiter.hit('b', limit);
  t.mock.timers.tick(60_000);
  limiter.hit('a', limit);
});
