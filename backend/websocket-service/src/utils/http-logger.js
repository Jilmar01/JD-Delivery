// Registra ruta, estado y duración sin guardar parámetros de la URL.
import morgan from 'morgan';

import { logger } from './logger.js';

export const httpLogger = morgan(
  (tokens, req, res) => JSON.stringify({
    event: 'http.request.completed',
    trace_id: req.traceId,
    method: tokens.method(req, res),
    path: req.path,
    status: Number(tokens.status(req, res)),
    duration_ms: Number(tokens['response-time'](req, res)),
    user_id: req.user?.id == null ? undefined : String(req.user.id)
  }),
  {
    stream: { write: (message) => logger.event('http', JSON.parse(message)) },
    // Las consultas del propio panel de Monitoreo no se registran (sería ruido).
    skip: (req) => req.originalUrl.startsWith('/api/monitoring')
  }
);
