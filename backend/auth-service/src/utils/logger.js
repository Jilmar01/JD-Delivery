// Implementar un fs para manejar archivos de log
import fs from 'node:fs';
// Implementar un path para manejar rutas de archivos
import path from 'node:path';
// Implementar fileURLToPath para convertir URL de archivo a ruta de archivo
import { fileURLToPath } from 'node:url';
// Implementar winston para manejar logs
import winston from 'winston';
import 'winston-daily-rotate-file';
import { getTraceId } from '../middleware/trace-context.js';

const { createLogger, format, transports } = winston;

const here = path.dirname(fileURLToPath(import.meta.url));
const serviceDir = path.resolve(here, '..', '..');

export const SERVICE_NAME = path.basename(serviceDir);

export const LOG_DIR =
  process.env.LOG_DIR ||
  path.resolve(serviceDir, '..', '..', 'logs', SERVICE_NAME);

const errorFile = path.join(LOG_DIR, 'error.log');

const dailyRotateTransport = new transports.DailyRotateFile({
  filename: 'application-%DATE%.log',
  datePattern: 'YYYY-MM-DD',
  dirname: LOG_DIR,
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '10d'
});

const base = createLogger({
  level: process.env.LOG_LEVEL || 'debug', // debug incluye los logs http de morgan
  format: format.combine(
    format.timestamp(),
    format.printf((info) => {
      const { timestamp, level, ...fields } = info;
      return JSON.stringify({
        timestamp,
        level: level.toLowerCase(),
        ...fields,
        service: SERVICE_NAME
      });
    })
  ),
  transports: [
    new transports.Console(),
    dailyRotateTransport,
    new transports.File({ filename: errorFile, level: 'error' })
  ],
  // Errores globales: excepciones y promesas rechazadas quedan en error.log.
  exceptionHandlers: [new transports.Console(), new transports.File({ filename: errorFile })],
  rejectionHandlers: [new transports.Console(), new transports.File({ filename: errorFile })]
});

const stringify = (value) => {
  if (value instanceof Error) return value.stack || value.message;
  if (value && typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
};

const write = (level) => (message, ...details) =>
  base.log({
    level,
    trace_id: getTraceId(),
    message: [message, ...details].map(stringify).join(' ')
  });

export const logger = {
  error: write('error'),
  warn: write('warn'),
  info: write('info'),
  http: write('http'),
  debug: write('debug'),
  event: (level, fields) => base.log({ level, trace_id: getTraceId(), ...fields })
};

export default logger;

// Resumen de la cantidad de entradas por nivel del archivo de log más reciente
// (Lab 4, pregunta 1). Ej.: { "INFO": 5, "ERROR": 2, "WARN": 1 }
export const getLogSummary = () => {
  if (!fs.existsSync(LOG_DIR)) return { archivo: null, niveles: {} };

  const files = fs
    .readdirSync(LOG_DIR)
    .filter((file) => /^application-.*\.log$/.test(file))
    .sort();

  const latest = files.at(-1);
  if (!latest) return { archivo: null, niveles: {} };

  const niveles = {};
  for (const line of fs.readFileSync(path.join(LOG_DIR, latest), 'utf-8').split('\n')) {
    let level;
    try {
      level = JSON.parse(line).level?.toUpperCase();
    } catch {
      level = line.match(/^\S+ \[(\w+)\]:/)?.[1];
    }
    if (level) niveles[level] = (niveles[level] || 0) + 1;
  }

  return { archivo: latest, niveles };
};
