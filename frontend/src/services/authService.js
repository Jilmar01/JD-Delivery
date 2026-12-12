import { mensajeConexion, mensajePorEstado } from '../utils/errores'

const AUTH_API_URL = import.meta.env.VITE_AUTH_API_URL || 'http://localhost:3003'

async function solicitarAuth(ruta, opciones) {
  try {
    return await fetch(`${AUTH_API_URL}/api/auth/${ruta}`, opciones)
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        mensajeConexion('el servicio de autenticación'),
        { cause: error }
      )
    }

    throw error
  }
}

async function leerRespuesta(respuesta, mensajePorDefecto) {
  let datos = {}

  try {
    datos = await respuesta.json()
  } catch (error) {
    if (respuesta.ok) {
      throw new Error('El servidor de autenticación devolvió una respuesta inválida.', {
        cause: error,
      })
    }
  }

  if (!respuesta.ok) {
    // 502/503 traen un mensaje útil (p. ej. "correo no configurado"); el resto de 5xx, uno genérico
    if (respuesta.status >= 500 && !([502, 503].includes(respuesta.status) && datos.message)) {
      throw new Error(
        mensajePorEstado(respuesta.status, 'El servicio de autenticación')
      )
    }

    throw new Error(datos.message || mensajePorDefecto)
  }

  return datos
}

export async function registrarUsuario({ usuario, correo, contrasena, rol }) {
  if (
    typeof usuario !== 'string' ||
    !usuario.trim() ||
    typeof correo !== 'string' ||
    !correo.trim() ||
    typeof contrasena !== 'string' ||
    !contrasena
  ) {
    throw new Error('Completa todos los campos.')
  }

  if (contrasena.length < 8) {
    throw new Error('La contraseña debe tener al menos 8 caracteres.')
  }

  if (new TextEncoder().encode(contrasena).length > 72) {
    throw new Error('La contraseña no puede superar 72 bytes.')
  }

  if (usuario.trim().length < 3 || usuario.trim().length > 50) {
    throw new Error('El nombre debe tener entre 3 y 50 caracteres.')
  }

  if (!['CLIENTE', 'REPARTIDOR'].includes(rol)) {
    throw new Error('El tipo de cuenta no es válido.')
  }

  const respuesta = await solicitarAuth('register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      username: usuario,
      email: correo,
      password: contrasena,
      role: rol === 'CLIENTE' ? 'CUSTOMER' : 'DELIVERY_PERSON',
    }),
  })

  return leerRespuesta(
    respuesta,
    'No se pudo crear la cuenta. Verifica tus datos.'
  )
}

export async function iniciarSesion(nombreUsuario, contrasena) {
  if (!nombreUsuario || !contrasena) {
    throw new Error('Ingresa tu usuario y contraseña.')
  }

  const respuesta = await solicitarAuth('login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      username: nombreUsuario,
      password: contrasena,
    }),
  })

  const datos = await leerRespuesta(
    respuesta,
    'No se pudo iniciar sesión. Verifica tus datos.'
  )

  return sesionDesdeRespuesta(datos)
}

// Convierte { data: { token, user } } del auth-service en la sesión que usa la app
function sesionDesdeRespuesta(datos) {
  const usuario = datos.data?.user || datos.data?.usuario || datos.data
  const rolRecibido = usuario?.rol || usuario?.role
  const rolNormalizado = String(rolRecibido || '').trim().toUpperCase()

  if (!usuario || !rolRecibido) {
    throw new Error(
      'El servidor respondió, pero no se encontró el rol del usuario.'
    )
  }

  if (typeof datos.data.token !== 'string' || !datos.data.token) {
    throw new Error(
      'El servidor respondió, pero no se encontró el token de autenticación.'
    )
  }

  return {
    ...usuario,
    nombre: usuario.nombre || usuario.username || '',
    correo: usuario.correo || usuario.email || '',
    rol:
      rolNormalizado === 'CUSTOMER'
        ? 'CLIENTE'
        : rolNormalizado === 'DELIVERY_PERSON'
          ? 'REPARTIDOR'
          : rolNormalizado,
    token: datos.data.token,
  }
}

// --- Inicio de sesión con Google (OAuth 2.0) ---

/** Dirección que inicia el flujo: el auth-service redirige a Google. */
export const URL_INICIO_GOOGLE = `${AUTH_API_URL}/api/auth/google`

/** true si el auth-service tiene configuradas las credenciales de Google. */
export async function googleDisponible() {
  try {
    const respuesta = await solicitarAuth('google/status')
    const datos = await respuesta.json()
    return Boolean(datos?.data?.enabled)
  } catch {
    return false
  }
}

/** Canjea el código de un solo uso que deja Google en la URL por la sesión. */
export async function canjearCodigoGoogle(codigo) {
  const respuesta = await solicitarAuth('google/exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: codigo }),
  })
  const datos = await leerRespuesta(respuesta, 'No se pudo iniciar sesión con Google.')
  return sesionDesdeRespuesta(datos)
}

/** Crea la cuenta nueva de Google con el rol elegido ('CLIENTE' | 'REPARTIDOR') y devuelve la sesión. */
export async function registrarConGoogle(codigo, rol) {
  if (!['CLIENTE', 'REPARTIDOR'].includes(rol)) {
    throw new Error('Elige si eres cliente o repartidor.')
  }
  const respuesta = await solicitarAuth('google/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: codigo,
      role: rol === 'CLIENTE' ? 'CUSTOMER' : 'DELIVERY_PERSON',
    }),
  })
  const datos = await leerRespuesta(respuesta, 'No se pudo crear la cuenta con Google.')
  return sesionDesdeRespuesta(datos)
}
