// JWT interno y autenticación de Socket.IO. Ejecutar con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'secreto-de-prueba';
process.env.DELIVERY_SERVICE_URL = 'http://localhost:3002';
process.env.SOCKET_SERVICE_URL = 'tcp://localhost:1234';
process.env.LOG_DIR = path.join(os.tmpdir(), 'jd-delivery-test-logs');
process.env.LOG_LEVEL = 'error';

const { createInternalToken, createInternalHeaders } = await import('../src/services/jwt.service.js');
const { authMiddleware } = await import('../src/middleware/auth.middleware.js');

const sign = (payload, secret = process.env.JWT_SECRET) => jwt.sign(payload, secret, { expiresIn: '5m' });

const authenticate = (token) => {
  const socket = { handshake: { auth: token === undefined ? {} : { token } } };
  let error = null;
  authMiddleware(socket, (err) => { error = err ?? null; });
  return { socket, error };
};

test('createInternalToken genera un JWT de servicio verificable con rol ADMIN por defecto', () => {
  const decoded = jwt.verify(createInternalToken(), process.env.JWT_SECRET);
  assert.equal(decoded.id, 'websocket-service');
  assert.equal(decoded.role, 'ADMIN');
});

test('createInternalToken respeta la identidad indicada y createInternalHeaders arma el Authorization', () => {
  const headers = createInternalHeaders({ id: 9, role: 'DELIVERY_PERSON' });
  const decoded = jwt.verify(headers.Authorization.replace('Bearer ', ''), process.env.JWT_SECRET);
  assert.equal(decoded.id, 9);
  assert.equal(decoded.role, 'DELIVERY_PERSON');
  assert.equal(headers['Content-Type'], 'application/json');
});

test('authMiddleware acepta un token válido y guarda el usuario en el socket', () => {
  const { socket, error } = authenticate(sign({ id: 5, role: 'DELIVERY_PERSON' }));
  assert.equal(error, null);
  assert.deepEqual(socket.user, { userId: '5', role: 'DELIVERY_PERSON' });
});

test('authMiddleware rechaza conexiones sin token, con firma falsa o con rol inválido', () => {
  assert.equal(authenticate(undefined).error.message, 'TOKEN_REQUIRED');
  assert.equal(authenticate(sign({ id: 1, role: 'ADMIN' }, 'otro')).error.message, 'INVALID_TOKEN');
  assert.equal(authenticate(sign({ id: 1, role: 'HACKER' })).error.message, 'INVALID_USER_ROLE');
  assert.equal(authenticate(sign({ role: 'ADMIN' })).error.message, 'INVALID_TOKEN_PAYLOAD');
});
