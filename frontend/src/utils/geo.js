// Utilidades de geometría para rutas (puntos en formato [lat, lng]).

const R = 6371000 // radio de la Tierra en metros

const latLng = (p) => (Array.isArray(p) ? p : [p.lat, p.lng])

/** Distancia aproximada en metros entre dos puntos (suficiente para distancias urbanas). */
export function distanciaM(a, b) {
  const [lat1, lng1] = latLng(a)
  const [lat2, lng2] = latLng(b)
  const x = ((lng2 - lng1) * Math.PI) / 180 * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180)
  const y = ((lat2 - lat1) * Math.PI) / 180
  return Math.sqrt(x * x + y * y) * R
}

/** Índice del punto del camino más cercano a `p` y a qué distancia está. */
export function masCercano(puntos, p) {
  let indice = 0
  let minimo = Infinity
  for (let i = 0; i < puntos.length; i += 1) {
    const d = distanciaM(puntos[i], p)
    if (d < minimo) {
      minimo = d
      indice = i
    }
  }
  return { indice, distancia: minimo }
}

/** Longitud total de un camino en metros. */
export function longitud(puntos) {
  let total = 0
  for (let i = 1; i < puntos.length; i += 1) total += distanciaM(puntos[i - 1], puntos[i])
  return total
}

/** Distancias acumuladas desde el inicio del camino hasta cada punto. */
export function acumulados(puntos) {
  const lista = [0]
  for (let i = 1; i < puntos.length; i += 1) lista.push(lista[i - 1] + distanciaM(puntos[i - 1], puntos[i]))
  return lista
}

/** Punto que está a `d` metros del inicio del camino, siguiendo sus tramos. */
export function puntoADistancia(puntos, acum, d) {
  if (d <= 0) return puntos[0]
  const total = acum[acum.length - 1]
  if (d >= total) return puntos[puntos.length - 1]

  let i = 1
  while (acum[i] < d) i += 1
  const tramo = acum[i] - acum[i - 1] || 1
  const t = (d - acum[i - 1]) / tramo
  const [lat1, lng1] = puntos[i - 1]
  const [lat2, lng2] = puntos[i]
  return [lat1 + (lat2 - lat1) * t, lng1 + (lng2 - lng1) * t]
}

/**
 * Proyecta `p` sobre el camino (sobre los segmentos, no solo los vértices), buscando a partir
 * del segmento `desde`. Devuelve el segmento, la distancia al camino y los metros recorridos.
 */
export function proyectar(puntos, p, desde = 0) {
  const [plat, plng] = latLng(p)
  const kx = Math.cos((plat * Math.PI) / 180) * (Math.PI / 180) * R
  const ky = (Math.PI / 180) * R
  let mejor = { segmento: Math.max(0, desde), distancia: Infinity, t: 0 }

  for (let i = Math.max(0, desde); i < puntos.length - 1; i += 1) {
    const ax = (puntos[i][1] - plng) * kx
    const ay = (puntos[i][0] - plat) * ky
    const bx = (puntos[i + 1][1] - plng) * kx
    const by = (puntos[i + 1][0] - plat) * ky
    const dx = bx - ax
    const dy = by - ay
    const largo2 = dx * dx + dy * dy
    const t = largo2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / largo2)) : 0
    const d = Math.hypot(ax + t * dx, ay + t * dy)
    if (d < mejor.distancia) mejor = { segmento: i, distancia: d, t }
  }
  return mejor
}

/**
 * Como `proyectar`, pero el repartidor solo avanza: primero se busca desde el último
 * segmento conocido hacia adelante (una ventana); solo si ahí no está sobre el camino
 * se busca en toda la ruta. Así, una ruta que pasa dos veces por la misma avenida
 * (ida y vuelta, retornos) no hace saltar el avance al otro paso.
 */
export function proyectarAdelante(puntos, p, desde = 0, tolerancia = 60, ventana = 400) {
  const inicio = Math.max(0, Math.min(desde, puntos.length - 2))
  const cercano = proyectar(puntos.slice(0, Math.min(puntos.length, inicio + ventana + 1)), p, inicio)
  if (cercano.distancia <= tolerancia) return cercano
  return proyectar(puntos, p)
}

/**
 * Tramo del camino entre dos posiciones (la anterior y la nueva del repartidor), siguiendo
 * las calles y solo hacia adelante desde `inicio` (último segmento conocido).
 * Devuelve { puntos, segmento } o null si alguna posición no está sobre el camino.
 */
export function tramoEntre(puntos, desde, hasta, { tolerancia = 60, inicio = 0 } = {}) {
  if (!puntos || puntos.length < 2) return null
  const a = proyectarAdelante(puntos, desde, inicio, tolerancia)
  const b = proyectarAdelante(puntos, hasta, a.segmento, tolerancia)
  if (a.distancia > tolerancia || b.distancia > tolerancia) return null
  if (b.segmento < a.segmento || (b.segmento === a.segmento && b.t < a.t)) return null

  return {
    puntos: [latLng(desde), ...puntos.slice(a.segmento + 1, b.segmento + 1), latLng(hasta)],
    segmento: b.segmento,
  }
}
