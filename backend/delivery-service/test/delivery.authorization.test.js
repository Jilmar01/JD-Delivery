// Autenticación y autorización por rol del delivery-service. Ejecutar con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'secreto-de-prueba';
process.env.DATABASE_URL ??= 'postgresql://u:p@localhost:5432/x';
process.env.LOG_DIR = path.join(os.tmpdir(), 'jd-delivery-test-logs');
process.env.LOG_LEVEL = 'error';

const { requireAuth, authorize } = await import('../src/middleware/auth.middleware.js');

const makeRes = () => ({
  statusCode: null,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; }
});

const run = (middleware, req) => {
  const res = makeRes();
  let nextCalled = false;
  const request = { get: () => undefined, ...req };
  middleware(request, res, () => { nextCalled = true; });
  return { res, nextCalled, request };
};

const sign = (payload, secret = process.env.JWT_SECRET) => jwt.sign(payload, secret, { expiresIn: '5m' });

test('requireAuth rechaza una petición sin token (401)', () => {
  const { res, nextCalled } = run(requireAuth, {});
  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('requireAuth rechaza un token firmado con otro secreto (401)', () => {
  const token = sign({ id: 1, role: 'ADMIN' }, 'otro-secreto');
  const { res, nextCalled } = run(requireAuth, { get: () => `Bearer ${token}` });
  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('requireAuth acepta un token válido y deja el usuario en req.user', () => {
  const token = sign({ id: 7, role: 'DELIVERY_PERSON' });
  const { nextCalled, request } = run(requireAuth, { get: () => `Bearer ${token}` });
  assert.equal(nextCalled, true);
  assert.equal(request.user.id, 7);
  assert.equal(request.user.role, 'DELIVERY_PERSON');
});

test('authorize permite un rol autorizado', () => {
  const { nextCalled } = run(authorize('ADMIN', 'DELIVERY_PERSON'), { user: { role: 'DELIVERY_PERSON' } });
  assert.equal(nextCalled, true);
});

test('authorize deniega un rol no autorizado (403)', () => {
  const { res, nextCalled } = run(authorize('ADMIN'), { user: { role: 'CUSTOMER' } });
  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
});

test('authorize deniega roles inexistentes y peticiones sin usuario', () => {
  assert.equal(run(authorize('ADMIN'), { user: { role: 'HACKER' } }).res.statusCode, 403);
  assert.equal(run(authorize('ADMIN'), {}).res.statusCode, 401);
});
