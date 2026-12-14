import { httpLogger } from './utils/http-logger.js';
import { logger, getLogSummary } from './utils/logger.js';
import express from 'express';
import http from 'node:http';

import { env } from './config/env.js';

import { createWebSocketServer } from './server/websocket.server.js';
import { createTcpClient } from './server/tcp.client.js';

import * as socketStore from './stores/socket.store.js';

import { createLocationService } from './services/location.service.js';

import { createOrderHandler } from './handlers/order.handler.js';
import defaultRoutes, { notFoundHandler } from './routes/default.routes.js';
import { createMonitoringRoutes } from './routes/monitoring.routes.js';
import { createLogStore } from './monitoring/log-store.js';
import { createHealthService } from './monitoring/health.service.js';
import { ADMIN_EVENTS, ADMIN_ROOM } from './protocols/message.types.js';
import jwt from 'jsonwebtoken';
import {
  getPendingOrderSearch,
  removePendingOrderSearch
} from './stores/pending-order-search.store.js';
import { traceContext } from './middleware/trace-context.js';

const app = express();

app.use(traceContext);
app.use((req, res, next) => {
  if (!req.originalUrl.startsWith('/api/monitoring')) {
    logger.event('info', {
      event: 'http.request.started',
      trace_id: req.traceId,
      method: req.method,
      path: req.path
    });
  }
  return next();
});
app.use(httpLogger);
app.use(express.json());
// Resumen de logs por nivel (Lab 4)
app.get('/logs/resumen', (req, res) => res.json(getLogSummary()));

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin === env.frontendUrl) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Trace-ID');
    res.setHeader('Access-Control-Expose-Headers', 'X-Trace-ID');
  }

  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/api/customer/orders/:orderId/search-status', (req, res) => {
  try {
    const orderId = Number(req.params.orderId);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ success: false, message: 'ID de pedido no válido.' });
    }

    const authorization = req.headers.authorization || '';
    const token = authorization.startsWith('Bearer ')
      ? authorization.slice(7)
      : null;
    if (!token) {
      return res.status(401).json({ success: false, message: 'Token requerido.' });
    }

    const decoded = jwt.verify(token, env.jwtSecret);
    const customerId = String(decoded.id || decoded.sub || '');
    if (!customerId || decoded.role !== 'CUSTOMER') {
      return res.status(403).json({ success: false, message: 'Acceso no permitido.' });
    }

    const update = getPendingOrderSearch(customerId, orderId);
    if (update) removePendingOrderSearch(customerId, orderId);

    return res.status(200).json({ success: true, data: update });
  } catch {
    return res.status(401).json({ success: false, message: 'Token no válido.' });
  }
});

const tcpClient = createTcpClient({
  serviceUrl: env.socketServiceUrl,

  onConnect: () => {
    logger.info('Conexión TCP establecida.');
  },

  onDisconnect: () => {
    logger.info('Conexión TCP cerrada.');
  },

  onError: (error) => {
    logger.error('Error TCP:', error.message);
  }
});

app.set('tcpClient', tcpClient);

// Panel de Monitoreo del administrador: logs de todos los servicios y su estado.
const logStore = createLogStore();
logStore.start();
app.use(
  '/api/monitoring',
  createMonitoringRoutes({
    env,
    logStore,
    healthService: createHealthService({ env, tcpClient })
  })
);
app.use(defaultRoutes);
app.use(notFoundHandler);

const httpServer = http.createServer(app);

const locationService = createLocationService();

const { io, notificationService, inboxService } = createWebSocketServer({
  httpServer,
  tcpClient,
  locationService,
  socketStore
});

const orderHandler = createOrderHandler({
  notificationService,
  inboxService,
  tcpClient,
  env
});

// Cada log nuevo de cualquier servicio llega en vivo a los administradores conectados.
logStore.onEntries((entries) => {
  io.to(ADMIN_ROOM).emit(ADMIN_EVENTS.LOG_ENTRIES, entries);
});

tcpClient.setMessageHandler((message) => {
  orderHandler.handleMessage(message);
});

const startServer = async () => {
  try {
    // Si el socket-service aún no está listo no se aborta: tcpClient reintenta solo.
    await tcpClient.connect().catch((error) => {
      logger.warn('socket-service no disponible, se reintentará:', error.message);
    });

    httpServer.listen(env.port, () => {
      console.log('-----------------------------------');
      console.log(`Servicio: ${env.serviceName}`);
      console.log(`Puerto: ${env.port}`);
      console.log(`URL: http://localhost:${env.port}`);
      console.log(`Health: http://localhost:${env.port}/api/websocket/health`);
  logger.info(`Servicio ${env.serviceName} escuchando en el puerto ${env.port}`);
      console.log('-----------------------------------');
    });
  } catch (error) {
    logger.error('No se pudo iniciar el servidor:', error.message);
    process.exit(1);
  }
};

const shutdown = () => {
  logger.info('Cerrando WebSocket Server...');

  tcpClient.disconnect();
  io.close();

  httpServer.close(() => {
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

startServer();
