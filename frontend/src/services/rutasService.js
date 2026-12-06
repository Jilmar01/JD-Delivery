// Ruta real por calles entre dos puntos, calculada con OSRM (OpenStreetMap).
// Se usa el servidor público de demostración: sin cuenta ni clave, con límite de uso,
// por eso las rutas se guardan en caché y solo se recalculan cuando el repartidor avanza.
const OSRM_URL = (import.meta.env.VITE_OSRM_URL || 'https://router.project-osrm.org').replace(/\/$/, '')

const cache = new Map()

/**
 * @returns {Promise<{ puntos: [number, number][], distanciaM: number, duracionS: number }>}
 *   puntos en formato [lat, lng], listos para un Polyline de Leaflet.
 */
export async function calcularRuta(origen, destino, { signal } = {}) {
  const clave = [origen.lat, origen.lng, destino.lat, destino.lng].map((n) => n.toFixed(5)).join(',')
  if (cache.has(clave)) return cache.get(clave)

  const respuesta = await fetch(
    `${OSRM_URL}/route/v1/driving/${origen.lng},${origen.lat};${destino.lng},${destino.lat}?overview=full&geometries=geojson`,
    { signal }
  )
  const datos = await respuesta.json().catch(() => null)
  const ruta = datos?.routes?.[0]

  if (!respuesta.ok || datos?.code !== 'Ok' || !ruta) {
    throw new Error('No se encontró un camino por calles entre los dos puntos.')
  }

  const resultado = {
    puntos: ruta.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distanciaM: ruta.distance,
    duracionS: ruta.duration,
  }
  cache.set(clave, resultado)
  return resultado
}

export function describirRuta({ distanciaM, duracionS }) {
  const distancia = distanciaM < 1000
    ? `${Math.round(distanciaM)} m`
    : `${(distanciaM / 1000).toLocaleString('es-EC', { maximumFractionDigits: 1 })} km`
  const minutos = Math.max(1, Math.round(duracionS / 60))
  const tiempo = minutos < 60 ? `${minutos} min` : `${Math.floor(minutos / 60)} h ${minutos % 60} min`
  return { distancia, tiempo }
}
