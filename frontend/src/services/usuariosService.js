import { mensajeConexion, mensajePorEstado } from '../utils/errores'

const AUTH_API_URL = import.meta.env.VITE_AUTH_API_URL || 'http://localhost:3003'

// id -> nombre de usuario. Se guarda para no consultar al servidor cada vez.
const cache = new Map()

/**
 * Traduce ids de usuario a sus nombres: { "1": "Kevin", "2": "Fabian" }.
 * Los ids que no se puedan resolver simplemente no aparecen en el resultado.
 */
export async function obtenerNombres(ids, token) {
  const todos = [...new Set(ids.filter((id) => id != null && id !== '').map(String))]
  const pendientes = todos.filter((id) => !cache.has(id))

  if (pendientes.length > 0 && token) {
    try {
      const respuesta = await fetch(
        `${AUTH_API_URL}/api/auth/users/names?ids=${encodeURIComponent(pendientes.join(','))}`,
        { headers: { Authorization: `Bearer ${token}` } }
      )
      const resultado = await respuesta.json().catch(() => null)

      if (respuesta.ok && resultado?.data) {
        for (const id of pendientes) {
          if (resultado.data[id]) cache.set(id, resultado.data[id])
        }
      }
    } catch {
      // Sin nombres: la pantalla muestra el identificador como respaldo
    }
  }

  return Object.fromEntries(
    todos.filter((id) => cache.has(id)).map((id) => [id, cache.get(id)])
  )
}

// --- Gestión de cuentas (panel del administrador) ---

async function solicitarAuth(ruta, token, opciones = {}) {
  let respuesta
  try {
    respuesta = await fetch(`${AUTH_API_URL}/api/auth${ruta}`, {
      ...opciones,
      headers: {
        ...(opciones.body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`,
      },
    })
  } catch (error) {
    throw new Error(mensajeConexion('el servicio de usuarios'), { cause: error })
  }

  const resultado = await respuesta.json().catch(() => null)
  if (!respuesta.ok || resultado?.success === false) {
    const error = new Error(
      resultado?.message || mensajePorEstado(respuesta.status, 'El servicio de usuarios')
    )
    error.status = respuesta.status
    throw error
  }
  return resultado?.data
}

/** Clientes y repartidores: [{ id, username, email, phone, role, active, createdAt }] */
export async function obtenerCuentas(token) {
  const datos = await solicitarAuth('/users', token)
  if (!Array.isArray(datos)) throw new Error('El servicio de usuarios devolvió un formato inválido.')
  return datos
}

/** Activa o desactiva una cuenta; devuelve la cuenta actualizada. */
export async function cambiarEstadoCuenta(id, activo, token) {
  return solicitarAuth(`/users/${id}/active`, token, {
    method: 'PATCH',
    body: JSON.stringify({ active: activo }),
  })
}

/** El administrador asigna una nueva contraseña (el servidor guarda solo su hash). */
export async function cambiarContrasenaCuenta(id, contrasena, token) {
  if (typeof contrasena !== 'string' || contrasena.length < 8) {
    throw new Error('La contraseña debe tener al menos 8 caracteres.')
  }
  if (new TextEncoder().encode(contrasena).length > 72) {
    throw new Error('La contraseña no puede superar 72 bytes.')
  }
  return solicitarAuth(`/users/${id}/password`, token, {
    method: 'PATCH',
    body: JSON.stringify({ password: contrasena }),
  })
}

/** Cambia el rol de una cuenta: 'CUSTOMER' o 'DELIVERY_PERSON'. */
export async function cambiarRolCuenta(id, rol, token) {
  return solicitarAuth(`/users/${id}/role`, token, {
    method: 'PATCH',
    body: JSON.stringify({ role: rol }),
  })
}
