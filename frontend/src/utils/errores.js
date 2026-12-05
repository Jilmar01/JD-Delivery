// Mensajes de error pensados para el usuario final (sin códigos técnicos).

/** Cuando ni siquiera se logra hablar con un servicio (servidor caído o sin red). */
export function mensajeConexion(servicio) {
  return `No pudimos comunicarnos con ${servicio}. Revisa tu conexión e inténtalo de nuevo en unos segundos.`
}

/** Mensaje según el código HTTP de la respuesta. */
export function mensajePorEstado(status, servicio) {
  if (status === 401) return 'Tu sesión expiró. Inicia sesión nuevamente.'
  if (status === 403) return 'No tienes permiso para realizar esta acción.'
  if (status === 404) return 'No encontramos lo que buscabas.'
  if (status === 429) return 'Hiciste demasiadas solicitudes seguidas. Espera un momento e inténtalo otra vez.'
  if (status >= 500) {
    return `${servicio} no está disponible por ahora. Ya lo estamos reintentando: vuelve a intentarlo en unos segundos.`
  }
  return 'No pudimos completar la solicitud. Inténtalo de nuevo.'
}

const ERRORES_DE_RED = /xhr poll error|websocket error|transport (error|close)|timeout|network|failed to fetch|econnrefused/i
const ERRORES_DE_SESION = /TOKEN_EXPIRED|INVALID_TOKEN|TOKEN_REQUIRED|INVALID_TOKEN_PAYLOAD/
const ERRORES_DE_ROL = /INVALID_USER_ROLE/

/** Traduce los errores técnicos de Socket.IO a un texto comprensible. */
export function mensajeAmigable(mensaje) {
  const texto = String(mensaje ?? '')

  if (ERRORES_DE_RED.test(texto)) {
    return 'Se perdió la conexión con el servidor. Estamos reconectando automáticamente…'
  }
  if (ERRORES_DE_SESION.test(texto)) {
    return 'Tu sesión expiró. Cierra sesión e inicia de nuevo para seguir recibiendo pedidos.'
  }
  if (ERRORES_DE_ROL.test(texto)) {
    return 'Tu usuario no tiene permiso para usar esta sección.'
  }

  return texto || 'Ocurrió un problema inesperado. Inténtalo de nuevo.'
}
