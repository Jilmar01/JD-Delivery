import { WS_URL } from './pedidosService'
import { mensajeConexion, mensajePorEstado } from '../utils/errores'

// API de Monitoreo (websocket-service): solo para el administrador.
async function consultar(ruta, token) {
  let respuesta
  try {
    respuesta = await fetch(`${WS_URL}/api/monitoring${ruta}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    throw new Error(mensajeConexion('el servicio de monitoreo'))
  }

  const datos = await respuesta.json().catch(() => null)
  if (!respuesta.ok || !datos?.success) {
    const error = new Error(
      datos?.message || mensajePorEstado(respuesta.status, 'El servicio de monitoreo')
    )
    error.status = respuesta.status
    throw error
  }
  return datos.data
}

export const obtenerSalud = (token) => consultar('/health', token)

export const obtenerEstadisticas = (token, minutos) =>
  consultar(`/stats?minutes=${minutos}`, token)

function parametrosDeFiltro({ minutos, servicio, nivel, texto }) {
  const parametros = new URLSearchParams({ minutes: String(minutos) })
  if (servicio) parametros.set('service', servicio)
  if (nivel) parametros.set('level', nivel)
  if (texto) parametros.set('q', texto)
  return parametros
}

export function obtenerLogs(token, { limite = 200, ...filtros }) {
  const parametros = parametrosDeFiltro(filtros)
  parametros.set('limit', String(limite))
  return consultar(`/logs?${parametros}`, token)
}

/** Logs que cumplen los filtros, contados por intervalo y nivel (para el gráfico del visor). */
export const obtenerHistogramaLogs = (token, filtros) =>
  consultar(`/logs/histogram?${parametrosDeFiltro(filtros)}`, token)
