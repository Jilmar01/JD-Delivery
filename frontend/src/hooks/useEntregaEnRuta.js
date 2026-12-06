import { useState } from 'react'
import { useRuta } from './useRuta'
import { useSimulacionRecorrido } from './useSimulacionRecorrido'
import { distanciaM } from '../utils/geo'

// La ruta termina en la calle más cercana, que puede quedar a unos metros de la dirección.
const DISTANCIA_LLEGADA_M = 80

/**
 * Entrega en curso del repartidor unida a su recorrido (simulado: todo corre en una sola computadora).
 *  - "Iniciar entrega": la entrega pasa a En camino y la moto arranca sola por la ruta.
 *  - "Marcar como entregado" solo se habilita al llegar al punto de entrega.
 */
export function useEntregaEnRuta({ posicion, entregas, alMover, alAvanzar }) {
  const entregaActiva = entregas.find(
    (e) => Number.isFinite(e.entregaLat) && Number.isFinite(e.entregaLng)
  ) ?? null
  const destino = entregaActiva ? { lat: entregaActiva.entregaLat, lng: entregaActiva.entregaLng } : null

  const { ruta, camino, estado: estadoRuta, reintentar } = useRuta(entregaActiva ? posicion : null, destino)
  const simulacion = useSimulacionRecorrido({ ruta, alMover, clave: entregaActiva?.pedidoId ?? null })
  const [enviando, setEnviando] = useState(false)

  const enDestino = Boolean(
    entregaActiva &&
      posicion &&
      (simulacion.llego || distanciaM(posicion, [destino.lat, destino.lng]) <= DISTANCIA_LLEGADA_M)
  )

  const esActiva = (entrega) => entregaActiva && entrega.pedidoId === entregaActiva.pedidoId

  async function iniciarEntrega(entrega) {
    setEnviando(true)
    const ok = await alAvanzar(entrega, 'IN_TRANSIT')
    setEnviando(false)
    if (ok && esActiva(entrega) && !enDestino) simulacion.iniciar()
  }

  function continuarRecorrido() {
    simulacion.iniciar()
  }

  async function terminarEntrega(entrega) {
    setEnviando(true)
    let ok = true
    if (entrega.estado === 'CONFIRMED') ok = await alAvanzar(entrega, 'IN_TRANSIT')
    if (ok) await alAvanzar(entrega, 'DELIVERED')
    setEnviando(false)
  }

  return {
    entregaActiva,
    ruta,
    camino,
    estadoRuta,
    reintentar,
    simulando: simulacion.simulando,
    enDestino,
    enviando,
    esActiva,
    iniciarEntrega,
    continuarRecorrido,
    terminarEntrega,
  }
}
