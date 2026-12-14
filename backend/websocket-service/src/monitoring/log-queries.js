// Consultas sobre las entradas de log en memoria: listado filtrado y estadísticas.

const NIVELES = ['error', 'warn', 'info', 'http', 'debug'];
const MAX_LIMITE = 500;
const RETENCION_MIN = 24 * 60;

// El servicio de despacho habla TCP (no HTTP): su actividad se mide con estos eventos.
const EVENTOS = {
  pedidosDespacho: { message: 'Nuevo pedido recibido', event: 'dispatch.order.received' },
  ofertasAceptadas: { message: 'Oferta aceptada', event: 'offer.accepted' },
  conexionesTcp: { message: 'Nueva conexión TCP', event: 'tcp.connection.opened' }
};
const nuevoResumen = (service) => ({
  service, total: 0, error: 0, warn: 0, requests: 0, totalMs: 0, ultimoError: null,
  niveles: { error: 0, warn: 0, info: 0, http: 0, debug: 0 },
  eventos: { pedidosDespacho: 0, ofertasAceptadas: 0, conexionesTcp: 0 }
});

const minutosValidos = (valor, defecto) => {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 24 * 60) : defecto;
};

const claseHttp = (status) => `${Math.floor(status / 100)}xx`;
const coincideTexto = (entry, texto) => !texto || [
  entry.message,
  entry.event,
  entry.trace_id,
  entry.user_id,
  entry.order_id
].some((value) => value != null && String(value).toLowerCase().includes(texto));

/** Entradas más recientes primero, filtradas por servicio, nivel, texto y tiempo. */
export const consultarLogs = (entries, { service, level, q, minutes, limit } = {}) => {
  const desde = Date.now() - minutosValidos(minutes, 60) * 60 * 1000;
  const texto = typeof q === 'string' ? q.trim().toLowerCase() : '';
  const niveles = typeof level === 'string' && level
    ? level.split(',').filter((n) => NIVELES.includes(n))
    : null;
  const tope = Math.min(Math.max(Number(limit) || 200, 1), MAX_LIMITE);

  const resultado = [];
  for (let i = entries.length - 1; i >= 0 && resultado.length < tope; i -= 1) {
    const e = entries[i];
    if (e.ts < desde) break;
    if (service && e.service !== service) continue;
    if (niveles && !niveles.includes(e.level)) continue;
    if (!coincideTexto(e, texto)) continue;
    resultado.push(e);
  }
  return resultado;
};

/**
 * Logs que cumplen los filtros del visor (servicio, nivel, texto), contados por intervalo y nivel.
 * Cuenta todas las entradas del periodo, no solo las que caben en la tabla.
 * Incluye el total del periodo anterior (misma duración) para saber si sube o baja.
 */
export const histogramaLogs = (entries, { service, level, q, minutes } = {}) => {
  const minutos = minutosValidos(minutes, 60);
  const ahora = Date.now();
  const desde = ahora - minutos * 60 * 1000;
  const desdeAnterior = minutos * 2 <= RETENCION_MIN ? desde - minutos * 60 * 1000 : null;
  const texto = typeof q === 'string' ? q.trim().toLowerCase() : '';
  const niveles = typeof level === 'string' && level
    ? level.split(',').filter((n) => NIVELES.includes(n))
    : null;

  const intervaloMin = Math.max(1, Math.ceil(minutos / 60));
  const intervaloMs = intervaloMin * 60 * 1000;
  const inicio = Math.floor(desde / intervaloMs) * intervaloMs;
  const buckets = Array.from({ length: Math.ceil((ahora - inicio) / intervaloMs) }, (_, i) => ({
    t: inicio + i * intervaloMs,
    error: 0,
    warn: 0,
    info: 0,
    http: 0,
    debug: 0
  }));

  let total = 0;
  let anterior = desdeAnterior == null ? null : 0;
  let requests = 0;
  let totalMs = 0;
  const limite = desdeAnterior ?? desde;

  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const e = entries[i];
    if (e.ts < limite) break;
    if (service && e.service !== service) continue;
    if (niveles && !niveles.includes(e.level)) continue;
    if (!coincideTexto(e, texto)) continue;

    if (e.ts < desde) {
      anterior += 1;
      continue;
    }
    total += 1;
    const bucket = buckets[Math.floor((e.ts - inicio) / intervaloMs)];
    if (bucket && e.level in bucket) bucket[e.level] += 1;
    if (e.http) {
      requests += 1;
      totalMs += e.http.ms;
    }
  }

  return {
    intervaloMin,
    buckets,
    total,
    anterior,
    avgMs: requests > 0 ? Math.round((totalMs / requests) * 10) / 10 : null
  };
};

/**
 * Estadísticas del periodo: entradas por intervalo y nivel, resumen por servicio
 * (errores, avisos, peticiones HTTP, tiempo medio) y peticiones por clase de estado.
 */
export const calcularEstadisticas = (entries, servicios, { minutes } = {}) => {
  const minutos = minutosValidos(minutes, 60);
  const ahora = Date.now();
  const desde = ahora - minutos * 60 * 1000;

  // Como máximo ~60 barras: 1 min hasta 1 h, luego intervalos más grandes.
  const intervaloMin = Math.max(1, Math.ceil(minutos / 60));
  const intervaloMs = intervaloMin * 60 * 1000;
  const inicio = Math.floor(desde / intervaloMs) * intervaloMs;
  const cantidad = Math.ceil((ahora - inicio) / intervaloMs);

  const buckets = Array.from({ length: cantidad }, (_, i) => ({
    t: inicio + i * intervaloMs,
    error: 0,
    warn: 0,
    info: 0,
    http: 0,
    debug: 0
  }));

  const porServicio = new Map(
    servicios.map((s) => [s, nuevoResumen(s)])
  );
  const http = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  const totales = { error: 0, warn: 0, info: 0, http: 0, debug: 0 };

  let i = entries.length - 1;
  for (; i >= 0; i -= 1) {
    const e = entries[i];
    if (e.ts < desde) break;

    const bucket = buckets[Math.floor((e.ts - inicio) / intervaloMs)];
    if (bucket && e.level in bucket) bucket[e.level] += 1;
    if (e.level in totales) totales[e.level] += 1;

    if (!porServicio.has(e.service)) {
      porServicio.set(e.service, nuevoResumen(e.service));
    }
    const s = porServicio.get(e.service);
    s.total += 1;
    if (e.level in s.niveles) s.niveles[e.level] += 1;
    if (e.level === 'error') {
      s.error += 1;
      if (!s.ultimoError) s.ultimoError = { ts: e.ts, message: e.message.split('\n')[0] };
    }
    if (e.level === 'warn') s.warn += 1;
    if (e.level === 'info') {
      for (const [clave, evento] of Object.entries(EVENTOS)) {
        if (e.event === evento.event || e.message.startsWith(evento.message)) {
          s.eventos[clave] += 1;
        }
      }
    }
    if (e.http) {
      s.requests += 1;
      s.totalMs += e.http.ms;
      const clase = claseHttp(e.http.status);
      if (clase in http) http[clase] += 1;
    }
  }

  // Periodo anterior de la misma duración, para saber si algo sube o baja.
  // Solo si cabe en lo que se guarda en memoria (24 h).
  let anterior = null;
  if (minutos * 2 <= RETENCION_MIN) {
    const desdeAnterior = desde - minutos * 60 * 1000;
    anterior = { error: 0, warn: 0, info: 0, http: 0, debug: 0, errores5xx: 0, avgMs: null };
    let requests = 0;
    let totalMs = 0;
    for (; i >= 0; i -= 1) {
      const e = entries[i];
      if (e.ts < desdeAnterior) break;
      if (e.level in anterior) anterior[e.level] += 1;
      if (e.http) {
        requests += 1;
        totalMs += e.http.ms;
        if (e.http.status >= 500) anterior.errores5xx += 1;
      }
    }
    anterior.avgMs = requests > 0 ? Math.round((totalMs / requests) * 10) / 10 : null;
  }

  return {
    desde,
    hasta: ahora,
    intervaloMin,
    buckets,
    totales,
    anterior,
    http,
    servicios: [...porServicio.values()].map(({ totalMs, ...s }) => ({
      ...s,
      avgMs: s.requests > 0 ? Math.round((totalMs / s.requests) * 10) / 10 : null
    }))
  };
};
