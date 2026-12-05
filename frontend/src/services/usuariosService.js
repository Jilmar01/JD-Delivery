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
