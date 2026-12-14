import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'jd-logs-propios-'));

const { parseLinea, createLogStore } = await import('../src/monitoring/log-store.js');
const { consultarLogs, calcularEstadisticas } = await import('../src/monitoring/log-queries.js');

const hace = (minutos) => new Date(Date.now() - minutos * 60 * 1000).toISOString();

test('parseLinea reconoce nivel, mensaje y los datos de una petición HTTP', () => {
  const info = parseLinea('2026-12-05T20:44:16.852Z [INFO]: Pedido creado', 'order-service');
  assert.equal(info.level, 'info');
  assert.equal(info.service, 'order-service');
  assert.equal(info.message, 'Pedido creado');

  const http = parseLinea('2026-12-05T20:44:16.852Z [HTTP]: GET /api/orders 304 - - 8.662 ms', 'order-service');
  assert.deepEqual(http.http, { method: 'GET', url: '/api/orders', status: 304, ms: 8.662 });

  assert.equal(parseLinea('    at Object.<anonymous> (file.js:1:1)', 'x'), null);
});

test('el log store lee todos los servicios, une stack traces y avisa solo de lo nuevo', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jd-logs-'));
  fs.mkdirSync(path.join(root, 'order-service'));
  fs.mkdirSync(path.join(root, 'auth-service'));
  const archivoOrder = path.join(root, 'order-service', 'application-2026-12-05.log');
  fs.writeFileSync(archivoOrder, `${hace(5)} [ERROR]: Falló algo\n    at linea 1\n${hace(4)} [INFO]: Listo\n`);
  fs.writeFileSync(
    path.join(root, 'auth-service', 'application-2026-12-05.log'),
    `${hace(3)} [HTTP]: POST /api/auth/login 500 10 - 12.5 ms\n`
  );

  const store = createLogStore({ root });
  store.refrescar({ notificar: false });
  assert.deepEqual(store.servicios(), ['auth-service', 'order-service']);
  assert.equal(store.entradas().length, 3);
  assert.match(store.entradas()[0].message, /Falló algo\n {4}at linea 1/);

  const recibidas = [];
  store.onEntries((nuevas) => recibidas.push(...nuevas));
  fs.appendFileSync(archivoOrder, `${hace(0)} [WARN]: Lento\n`);
  store.refrescar();
  assert.equal(recibidas.length, 1);
  assert.equal(recibidas[0].level, 'warn');
});

test('consultarLogs filtra por servicio, nivel, texto y devuelve lo más reciente primero', () => {
  const entries = [
    { ts: Date.now() - 3000, service: 'a', level: 'info', message: 'pedido 1' },
    { ts: Date.now() - 2000, service: 'b', level: 'error', message: 'pedido 2 falló' },
    {
      ts: Date.now() - 1000,
      service: 'a',
      level: 'error',
      message: 'falló la autenticación',
      trace_id: 'a4d98086-74dd-4682-a402-103ec4cd3eb1'
    }
  ];

  assert.deepEqual(consultarLogs(entries, {}).map((e) => e.message), ['falló la autenticación', 'pedido 2 falló', 'pedido 1']);
  assert.equal(consultarLogs(entries, { service: 'a', level: 'error' }).length, 1);
  assert.equal(consultarLogs(entries, { q: 'PEDIDO 2' })[0].service, 'b');
  assert.equal(consultarLogs(entries, { q: 'a4d98086-74dd-4682-a402-103ec4cd3eb1' })[0].trace_id, 'a4d98086-74dd-4682-a402-103ec4cd3eb1');
  assert.equal(consultarLogs(entries, { limit: 1 }).length, 1);
});

test('calcularEstadisticas agrupa por intervalo, nivel, servicio y clase HTTP', () => {
  const entries = [
    { ts: Date.now() - 50 * 60 * 1000, service: 'a', level: 'error', message: 'x' },
    { ts: Date.now() - 1000, service: 'a', level: 'http', message: '', http: { status: 200, ms: 10 } },
    { ts: Date.now() - 500, service: 'b', level: 'http', message: '', http: { status: 503, ms: 30 } }
  ];

  const st = calcularEstadisticas(entries, ['a', 'b', 'c'], { minutes: 60 });
  assert.equal(st.intervaloMin, 1);
  assert.ok(st.buckets.length >= 60 && st.buckets.length <= 61);
  assert.deepEqual(st.http, { '2xx': 1, '3xx': 0, '4xx': 0, '5xx': 1 });
  assert.equal(st.totales.error, 1);

  const a = st.servicios.find((s) => s.service === 'a');
  assert.equal(a.error, 1);
  assert.equal(a.avgMs, 10);
  assert.deepEqual(a.niveles, { error: 1, warn: 0, info: 0, http: 1, debug: 0 });
  assert.equal(st.servicios.find((s) => s.service === 'c').total, 0);

  // 24 h se resumen en ~60 barras de 24 minutos
  assert.equal(calcularEstadisticas([], [], { minutes: 1440 }).intervaloMin, 24);
});
