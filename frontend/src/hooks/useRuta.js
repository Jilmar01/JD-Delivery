import { useEffect, useState } from 'react'
import { calcularRuta } from '../services/rutasService'
import { longitud, proyectarAdelante } from '../utils/geo'

// Mientras el repartidor siga sobre el camino (a menos de 60 m), la ruta se recorta
// localmente; solo si se desvía se pide una nueva al servidor de rutas.
const TOLERANCIA_M = 60

const valido = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng)
const fijo = (n, decimales) => Number(n).toFixed(decimales)

/**
 * Ruta por calles desde `origen` hasta `destino`.
 * Devuelve:
 *  - ruta:   lo que falta recorrer { puntos, distanciaM, duracionS }
 *  - camino: la ruta completa calculada (para animar al repartidor siguiendo las calles)
 *  - estado: 'sin-datos' | 'cargando' | 'lista' | 'error'
 *  - reintentar()
 */
export function useRuta(origen, destino) {
  const [resultado, setResultado] = useState({ clave: '', destino: '', ruta: null, error: false })
  const [intento, setIntento] = useState(0)
  // Segmento de la ruta por el que va el repartidor: el avance solo sigue hacia adelante
  const [avance, setAvance] = useState({ camino: null, segmento: 0 })

  const hayDatos = valido(origen) && valido(destino)
  const claveDestino = hayDatos ? `${fijo(destino.lat, 5)},${fijo(destino.lng, 5)}` : ''

  // ¿La ruta que ya tenemos (mismo destino) sigue sirviendo desde la posición actual?
  const camino = resultado.destino === claveDestino ? resultado.ruta : null
  const desdeSegmento = avance.camino === camino ? avance.segmento : 0
  const cercano = camino && hayDatos
    ? proyectarAdelante(camino.puntos, origen, desdeSegmento, TOLERANCIA_M)
    : null
  const sobreElCamino = Boolean(cercano && cercano.distancia <= TOLERANCIA_M)

  // Se recuerda el avance (patrón de estado derivado: se actualiza durante el render).
  if (sobreElCamino && (avance.camino !== camino || avance.segmento !== cercano.segmento)) {
    setAvance({ camino, segmento: cercano.segmento })
  }

  // Solo se pide una ruta nueva si no hay una utilizable (posición redondeada a ~11 m).
  const claveConsulta = hayDatos && !sobreElCamino
    ? `${fijo(origen.lat, 4)},${fijo(origen.lng, 4)},${claveDestino}`
    : ''

  useEffect(() => {
    if (!claveConsulta) return undefined

    const [oLat, oLng, dLat, dLng] = claveConsulta.split(',').map(Number)
    const control = new AbortController()
    const destinoConsulta = `${fijo(dLat, 5)},${fijo(dLng, 5)}`

    calcularRuta({ lat: oLat, lng: oLng }, { lat: dLat, lng: dLng }, { signal: control.signal })
      .then((ruta) => setResultado({ clave: claveConsulta, destino: destinoConsulta, ruta, error: false }))
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setResultado({ clave: claveConsulta, destino: destinoConsulta, ruta: null, error: true })
        }
      })

    return () => control.abort()
  }, [claveConsulta, intento])

  let ruta = null
  if (sobreElCamino) {
    // Lo que falta: desde la posición actual por el resto del camino.
    const restantes = [[origen.lat, origen.lng], ...camino.puntos.slice(cercano.segmento + 1)]
    const total = camino.distanciaM || 1
    const falta = Math.min(total, longitud(restantes))
    ruta = {
      puntos: restantes,
      distanciaM: falta,
      duracionS: camino.duracionS * (falta / total),
    }
  } else if (camino && hayDatos && resultado.clave === claveConsulta) {
    // Ruta recién calculada desde esta posición (si está lejos de la calle, se une a ella).
    ruta = { ...camino, puntos: [[origen.lat, origen.lng], ...camino.puntos] }
  }
  // Si el repartidor se salió del camino no se muestra la ruta vieja: se calcula otra.

  const estado = !hayDatos
    ? 'sin-datos'
    : ruta
      ? 'lista'
      : resultado.clave === claveConsulta && resultado.error
        ? 'error'
        : 'cargando'

  return {
    ruta,
    camino: hayDatos ? camino : null,
    estado,
    reintentar: () => setIntento((n) => n + 1),
  }
}
