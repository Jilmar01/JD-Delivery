// Lee los logs de TODOS los servicios (JD-Delivery/logs/<servicio>/application-*.log),
// los mantiene en memoria (últimas 24 h) y avisa de cada entrada nueva.
// Es la fuente del panel de Monitoreo del administrador.
//
// Admite logs JSON Lines y el formato anterior con prefijo de fecha.
// Las líneas sin fecha (stack traces) se agregan al mensaje anterior.

import fs from 'node:fs';
import path from 'node:path';

import { LOG_DIR } from '../utils/logger.js';

const RETENCION_MS = 24 * 60 * 60 * 1000;
const INTERVALO_MS = 2000;
const LINEA = /^(\d{4}-\d{2}-\d{2}T[\d:.]+Z) \[(\w+)\]: ?(.*)$/;
const HTTP = /^([A-Z]+) (\S+) (\d{3}) \S+ - ([\d.]+) ms$/;

export const LOGS_ROOT = process.env.LOGS_ROOT || path.dirname(LOG_DIR);

const parseHttp = (mensaje) => {
  const m = mensaje.match(HTTP);
  return m ? { method: m[1], url: m[2], status: Number(m[3]), ms: Number(m[4]) } : null;
};

export const parseLinea = (linea, servicio) => {
  try {
    const parsed = JSON.parse(linea);
    if (typeof parsed.timestamp === 'string' && typeof parsed.level === 'string') {
      const ts = Date.parse(parsed.timestamp);
      if (!Number.isFinite(ts)) return null;

      const entry = {
        ts,
        service: parsed.service || servicio,
        level: parsed.level.toLowerCase(),
        message: typeof parsed.event === 'string'
          ? JSON.stringify(parsed)
          : parsed.message || JSON.stringify(parsed),
        event: parsed.event,
        trace_id: parsed.trace_id,
        user_id: parsed.user_id,
        order_id: parsed.order_id
      };
      if (
        entry.level === 'http' &&
        parsed.event === 'http.request.completed' &&
        Number.isFinite(parsed.status) &&
        Number.isFinite(parsed.duration_ms)
      ) {
        entry.http = {
          method: parsed.method,
          url: parsed.path,
          status: parsed.status,
          ms: parsed.duration_ms
        };
      }
      return entry;
    }
  } catch {
    // Los archivos antiguos usan el formato de texto con prefijo de fecha.
  }

  const m = linea.match(LINEA);
  if (!m) return null;

  const level = m[2].toLowerCase();
  const entry = {
    ts: Date.parse(m[1]),
    service: servicio,
    level,
    message: m[3]
  };
  if (level === 'http') entry.http = parseHttp(m[3]);
  return entry;
};

export const createLogStore = ({ root = LOGS_ROOT, intervalo = INTERVALO_MS } = {}) => {
  let entries = [];
  const archivos = new Map(); // ruta -> { offset, resto, ultima }
  const oyentes = new Set();
  let siguienteId = 1;
  let timer = null;

  const archivosActuales = () => {
    if (!fs.existsSync(root)) return [];
    const limite = Date.now() - RETENCION_MS - 60 * 60 * 1000;
    const lista = [];

    for (const servicio of fs.readdirSync(root)) {
      const dir = path.join(root, servicio);
      if (!fs.statSync(dir).isDirectory()) continue;

      for (const nombre of fs.readdirSync(dir)) {
        if (!/^application-.*\.log$/.test(nombre)) continue;
        const ruta = path.join(dir, nombre);
        const stat = fs.statSync(ruta);
        if (stat.mtimeMs >= limite) lista.push({ ruta, servicio, size: stat.size });
      }
    }
    return lista;
  };

  const leerNuevo = ({ ruta, servicio, size }) => {
    let estado = archivos.get(ruta);
    if (!estado || size < estado.offset) {
      // Archivo nuevo o truncado: se lee desde el inicio.
      estado = { offset: 0, resto: '', ultima: null };
      archivos.set(ruta, estado);
    }
    if (size === estado.offset) return [];

    const fd = fs.openSync(ruta, 'r');
    const buffer = Buffer.alloc(size - estado.offset);
    fs.readSync(fd, buffer, 0, buffer.length, estado.offset);
    fs.closeSync(fd);
    estado.offset = size;

    const texto = estado.resto + buffer.toString('utf8');
    const lineas = texto.split(/\r?\n/);
    estado.resto = lineas.pop(); // línea incompleta: se completa en la siguiente lectura

    const nuevas = [];
    for (const linea of lineas) {
      if (!linea.trim()) continue;
      const entry = parseLinea(linea, servicio);
      if (entry) {
        entry.id = siguienteId++;
        nuevas.push(entry);
        estado.ultima = entry;
      } else if (estado.ultima) {
        estado.ultima.message += `\n${linea}`;
      }
    }
    return nuevas;
  };

  const refrescar = ({ notificar = true } = {}) => {
    const nuevas = [];
    let lista = [];
    try {
      lista = archivosActuales();
    } catch {
      return [];
    }

    for (const archivo of lista) {
      try {
        nuevas.push(...leerNuevo(archivo));
      } catch {
        // Archivo rotado o bloqueado justo ahora: se reintenta en el siguiente ciclo.
      }
    }

    if (nuevas.length > 0) {
      nuevas.sort((a, b) => a.ts - b.ts);
      entries.push(...nuevas);
      const limite = Date.now() - RETENCION_MS;
      if (entries[0]?.ts < limite) entries = entries.filter((e) => e.ts >= limite);
      if (notificar) for (const oyente of oyentes) oyente(nuevas);
    }
    return nuevas;
  };

  return {
    start() {
      refrescar({ notificar: false });
      timer = setInterval(() => refrescar(), intervalo);
      timer.unref?.();
    },
    stop() {
      clearInterval(timer);
    },
    refrescar,
    onEntries(oyente) {
      oyentes.add(oyente);
      return () => oyentes.delete(oyente);
    },
    servicios() {
      try {
        return [...new Set(archivosActuales().map((a) => a.servicio))].sort();
      } catch {
        return [];
      }
    },
    entradas() {
      return entries;
    }
  };
};
