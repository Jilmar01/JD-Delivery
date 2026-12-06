// Registra cada petición HTTP (método, URL, estado, tamaño y tiempo) en el logger (nivel http).
import morgan from 'morgan';

import { logger } from './logger.js';

export const httpLogger = morgan(
  ':method :url :status :res[content-length] - :response-time ms',
  {
    stream: { write: (message) => logger.http(message.trim()) },
    // Las consultas del propio panel de Monitoreo no se registran (sería ruido).
    skip: (req) => req.originalUrl.startsWith('/api/monitoring')
  }
);
