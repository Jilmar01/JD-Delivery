import { mensajeConexion, mensajePorEstado } from '../utils/errores'

// notification-service: avisos de la campana e historial del chat de cada pedido.
const NOTIFICATION_API_URL = (import.meta.env.VITE_NOTIFICATION_API_URL || 'http://localhost:3004').replace(/\/+$/, '')
const SERVICIO = 'el servicio de notificaciones'

async function pedir(ruta, token, opciones = {}) {
  let respuesta
  try {
    respuesta = await fetch(`${NOTIFICATION_API_URL}${ruta}`, {
      ...opciones,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opciones.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    throw new Error(mensajeConexion(SERVICIO))
  }

  const datos = await respuesta.json().catch(() => null)
  if (!respuesta.ok || datos?.success === false) {
    const error = new Error(
      respuesta.status === 401 || respuesta.status >= 500 || !datos?.message
        ? mensajePorEstado(respuesta.status, SERVICIO)
        : datos.message
    )
    error.status = respuesta.status
    throw error
  }
  return datos?.data
}

/** { items: [...], unread: n } con las últimas notificaciones del usuario. */
export const obtenerNotificaciones = (token) => pedir('/api/notifications', token)

export const marcarNotificacionLeida = (id, token) =>
  pedir(`/api/notifications/${id}/read`, token, { method: 'PATCH' })

/** Sin filtro marca todas; con { orderId, type } solo las de ese pedido o tipo. */
export const marcarNotificacionesLeidas = (token, filtro = {}) =>
  pedir('/api/notifications/read-all', token, { method: 'PATCH', body: JSON.stringify(filtro) })

/** Chat del pedido: { orderId, customerId, driverId, status, messages }. */
export const obtenerChat = (orderId, token) => pedir(`/api/conversations/${orderId}`, token)
