import { useEffect, useRef } from 'react'
import { useMap } from 'react-leaflet'
import L from 'leaflet'
import { acumulados, distanciaM, puntoADistancia, tramoEntre } from '../utils/geo'

const DURACION_MS = 950
const SALTO_MAXIMO_M = 3000 // más lejos que esto no se anima: el marcador aparece en el nuevo punto

/**
 * Marcador que se desliza entre posiciones en lugar de saltar.
 * Si se pasa `camino` (la ruta por calles), el movimiento sigue las calles; si el tramo
 * no está sobre el camino (por ejemplo, el repartidor se movió a mano), aparece directo.
 */
function MarcadorAnimado({ posicion, icono, popup, camino, arrastrable = false, alSoltar }) {
  const mapa = useMap()
  const marcadorRef = useRef(null)
  const alSoltarRef = useRef(alSoltar)
  const caminoRef = useRef(camino)
  // Último tramo recorrido sobre el camino actual: el avance solo sigue hacia adelante
  const avanceRef = useRef({ camino: null, segmento: 0 })

  useEffect(() => {
    alSoltarRef.current = alSoltar
    caminoRef.current = camino
  })

  // Crear el marcador una sola vez (y si cambia el ícono o si se puede arrastrar)
  useEffect(() => {
    const marcador = L.marker([posicion.lat, posicion.lng], { icon: icono, draggable: arrastrable }).addTo(mapa)
    marcador.on('dragend', (evento) => {
      const { lat, lng } = evento.target.getLatLng()
      alSoltarRef.current?.({ lat, lng })
    })
    marcadorRef.current = marcador
    return () => marcador.remove()
  }, [mapa, icono, arrastrable]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (popup) marcadorRef.current?.bindPopup(popup)
    else marcadorRef.current?.unbindPopup()
  }, [popup])

  // Animar hasta la nueva posición
  useEffect(() => {
    const marcador = marcadorRef.current
    if (!marcador) return undefined

    const desde = marcador.getLatLng()
    const hasta = [posicion.lat, posicion.lng]
    const distancia = distanciaM([desde.lat, desde.lng], hasta)

    const caminoActual = caminoRef.current
    if (avanceRef.current.camino !== caminoActual) avanceRef.current = { camino: caminoActual, segmento: 0 }

    const resultado = tramoEntre(caminoActual?.puntos, [desde.lat, desde.lng], hasta, {
      inicio: avanceRef.current.segmento,
    })
    if (resultado) avanceRef.current.segmento = resultado.segmento
    if (distancia < 1 || distancia > SALTO_MAXIMO_M || !resultado) {
      marcador.setLatLng(hasta)
      return undefined
    }

    const tramo = resultado.puntos

    const acum = acumulados(tramo)
    const total = acum[acum.length - 1]
    const inicio = performance.now()
    let cuadro

    const paso = (ahora) => {
      const t = Math.min(1, (ahora - inicio) / DURACION_MS)
      marcador.setLatLng(puntoADistancia(tramo, acum, total * t))
      if (t < 1) cuadro = requestAnimationFrame(paso)
    }
    cuadro = requestAnimationFrame(paso)

    return () => {
      cancelAnimationFrame(cuadro)
      marcador.setLatLng(hasta)
    }
  }, [posicion.lat, posicion.lng])

  return null
}

export default MarcadorAnimado
