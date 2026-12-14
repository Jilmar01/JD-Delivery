// Logger central (Lab 4): winston + rotación diaria.
//
//  - Consola y archivos en formato JSON Lines, con timestamp, nivel y servicio.
//  - logs/<servicio>/application-YYYY-MM-DD.log  (rotación diaria, gz, 20 MB, 10 días)
//  - logs/<servicio>/error.log                   (solo errores, incluye excepciones no controladas)
//
// Los logs se guardan en JD-Delivery/logs/<servicio>/ y el panel de Monitoreo del
// administrador los muestra (websocket-service los lee). Se puede cambiar el directorio
// con LOG_DIR y el nivel con LOG_LEVEL.
//
// API compatible con console: logger.info("mensaje", objetoOError, ...).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
