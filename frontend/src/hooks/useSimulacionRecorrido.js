import { useEffect, useRef, useState } from 'react'
import { acumulados, puntoADistancia } from '../utils/geo'

const INTERVALO_MS = 1000
const VELOCIDAD_POR_DEFECTO = 8 // m/s si la ruta no trae duración

/**
 * Simulación del recorrido del repartidor (todo corre en una sola computadora, sin GPS real):
 * cada segundo avanza por la ruta por calles y envía su posición con `alMover`,
 * igual que lo haría un teléfono con GPS. `factor` acelera el tiempo (x30 = 30 veces más rápido).
 * `clave` identifica la entrega: si cambia (otra entrega, o se entregó), la simulación se detiene.
 */
export function useSimulacionRecorrido({ ruta, alMover, clave }) {
  const [simulando, setSimulando] = useState(false)
  const [factor, setFactor] = useState(30)
  // Entrega en la que se llegó al destino: el aviso no pasa a la siguiente entrega
  const [llegoEn, setLlegoEn] = useState(null)

  const temporizador = useRef(null)
  const alMoverRef = useRef(alMover)
  const factorRef = useRef(factor)
  const claveRef = useRef(clave)

  useEffect(() => {
    alMoverRef.current = alMover
    factorRef.current = factor
    claveRef.current = clave
  })

  const detener = () => {
    clearInterval(temporizador.current)
    temporizador.current = null
    setSimulando(false)
  }

  useEffect(() => () => clearInterval(temporizador.current), [])

  const iniciar = () => {
    if (!ruta?.puntos?.length || temporizador.current) return

    const camino = ruta.puntos.map(([lat, lng]) => [lat, lng])
    const acum = acumulados(camino)
    const total = acum[acum.length - 1]
    const velocidad = ruta.duracionS > 0 ? ruta.distanciaM / ruta.duracionS : VELOCIDAD_POR_DEFECTO
    const claveInicial = claveRef.current
    let recorrido = 0

    setLlegoEn(null)
    setSimulando(true)

    temporizador.current = setInterval(() => {
      if (claveRef.current !== claveInicial) {
        detener()
        return
      }

      recorrido = Math.min(total, recorrido + velocidad * factorRef.current * (INTERVALO_MS / 1000))
      const [lat, lng] = puntoADistancia(camino, acum, recorrido)
      alMoverRef.current({ lat, lng })

      if (recorrido >= total) {
        detener()
        setLlegoEn(claveInicial)
      }
    }, INTERVALO_MS)
  }

  const llego = llegoEn !== null && llegoEn === clave

  return { simulando, factor, setFactor, llego, iniciar, detener }
}
