import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { NotificacionesContext } from './notificaciones'
import {
  obtenerNotificaciones,
  marcarNotificacionLeida,
  marcarNotificacionesLeidas,
  obtenerChat,
} from '../services/notificacionesService'

const SOCKET_URL = import.meta.env.VITE_WEBSOCKET_URL || 'http://localhost:4321'
const DURACION_AVISO_MS = 5000

/**
 * Campana y chat del pedido para el cliente y el repartidor.
 *  - Lista y estado "leído": REST a notification-service (:3004).
 *  - Avisos y mensajes en vivo: una conexión Socket.IO propia a websocket-service (:4321),
 *    separada de la del panel (canal 'notificaciones').
 */
function NotificacionesProvider({ usuario, children }) {
  const token = usuario?.token
  const activo = Boolean(
    token && ['CLIENTE', 'REPARTIDOR'].includes(usuario?.rol) && !usuario?.demo && !usuario?.modoDemostracion
  )

  const [bandeja, setBandeja] = useState({ items: [], sinLeer: 0 })
  const [aviso, setAviso] = useState(null)
  const [chatAbierto, setChatAbierto] = useState(null)
  const [chats, setChats] = useState({})
  const socketRef = useRef(null)
  const chatAbiertoRef = useRef(null)
  const temporizadorAviso = useRef(null)

  const refrescar = useCallback(() => {
    if (!activo) return
    obtenerNotificaciones(token)
      .then((datos) => setBandeja({ items: datos?.items ?? [], sinLeer: datos?.unread ?? 0 }))
      .catch(() => {
        // Sin notification-service la campana queda vacía; el resto de la app sigue igual.
      })
  }, [activo, token])

  const leerLocal = useCallback((coincide) => {
    setBandeja((actual) => {
      const marcadas = actual.items.filter((n) => !n.read && coincide(n)).length
      if (marcadas === 0) return actual
      return {
        items: actual.items.map((n) => (!n.read && coincide(n) ? { ...n, read: true } : n)),
        sinLeer: Math.max(0, actual.sinLeer - marcadas),
      }
    })
  }, [])

  const leerMensajesDelPedido = useCallback((orderId) => {
    leerLocal((n) => n.type === 'NEW_MESSAGE' && n.orderId === orderId)
    marcarNotificacionesLeidas(token, { orderId, type: 'NEW_MESSAGE' }).catch(() => {})
  }, [leerLocal, token])

  const mostrarAviso = useCallback((notificacion) => {
    clearTimeout(temporizadorAviso.current)
    setAviso(notificacion)
    temporizadorAviso.current = setTimeout(() => setAviso(null), DURACION_AVISO_MS)
  }, [])

  useEffect(() => {
    if (!activo) return undefined

    const socket = io(SOCKET_URL, {
      auth: { token, canal: 'notificaciones' },
      transports: ['polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    })
    socketRef.current = socket

    // Al conectar (y al reconectar) se vuelve a leer la lista por si llegó algo sin conexión.
    socket.on('connect', refrescar)

    socket.on('NOTIFICATION_NEW', (notificacion) => {
      if (!notificacion?.id) return
      const chatVisible = notificacion.type === 'NEW_MESSAGE' && chatAbiertoRef.current === notificacion.orderId
      const nueva = chatVisible ? { ...notificacion, read: true } : notificacion

      setBandeja((actual) => {
        const anterior = actual.items.find((n) => n.id === nueva.id)
        const sumar = !nueva.read && (!anterior || anterior.read) ? 1 : 0
        const restar = nueva.read && anterior && !anterior.read ? 1 : 0
        return {
          items: [nueva, ...actual.items.filter((n) => n.id !== nueva.id)].slice(0, 30),
          sinLeer: Math.max(0, actual.sinLeer + sumar - restar),
        }
      })

      if (chatVisible) {
        marcarNotificacionLeida(notificacion.id, token).catch(() => {})
      } else {
        mostrarAviso(notificacion)
      }
    })

    socket.on('CHAT_MESSAGE', (mensaje) => {
      if (!mensaje?.orderId) return
      setChats((actuales) => {
        const chat = actuales[mensaje.orderId]
        if (!chat?.mensajes || chat.mensajes.some((m) => m.id === mensaje.id)) return actuales
        return { ...actuales, [mensaje.orderId]: { ...chat, mensajes: [...chat.mensajes, mensaje] } }
      })
    })

    socket.on('CHAT_STATUS', ({ orderId, status } = {}) => {
      setChats((actuales) => {
        const chat = actuales[orderId]
        if (!chat) return actuales
        // Un chat que se abre después de haberlo consultado se vuelve a cargar al abrirlo.
        if (chat.estado === 'sin-chat') {
          const resto = { ...actuales }
          delete resto[orderId]
          return resto
        }
        return { ...actuales, [orderId]: { ...chat, status } }
      })
    })

    return () => {
      socket.disconnect()
      socketRef.current = null
      clearTimeout(temporizadorAviso.current)
    }
  }, [activo, token, refrescar, mostrarAviso])

  const cargarChat = useCallback((orderId) => {
    setChats((actuales) => ({ ...actuales, [orderId]: { ...actuales[orderId], estado: 'cargando' } }))
    obtenerChat(orderId, token)
      .then((chat) =>
        setChats((actuales) => ({
          ...actuales,
          [orderId]: {
            estado: 'listo',
            status: chat.status,
            customerId: chat.customerId,
            driverId: chat.driverId,
            mensajes: chat.messages ?? [],
          },
        }))
      )
      .catch((error) =>
        setChats((actuales) => ({
          ...actuales,
          [orderId]: error.status === 404
            ? { estado: 'sin-chat' }
            : { estado: 'error', error: error.message },
        }))
      )
  }, [token])

  const abrirChat = useCallback((orderId) => {
    const id = Number(orderId)
    if (!activo || !Number.isSafeInteger(id)) return
    chatAbiertoRef.current = id
    setChatAbierto(id)
    cargarChat(id)
    leerMensajesDelPedido(id)
  }, [activo, cargarChat, leerMensajesDelPedido])

  const cerrarChat = useCallback(() => {
    chatAbiertoRef.current = null
    setChatAbierto(null)
  }, [])

  const enviarMensaje = useCallback((orderId, texto) => new Promise((resolve, reject) => {
    const socket = socketRef.current
    if (!socket?.connected) {
      reject(new Error('Sin conexión con el servidor en tiempo real. Reintentando…'))
      return
    }
    socket.timeout(8000).emit('CHAT_SEND', { orderId, text: texto }, (errorTiempo, respuesta) => {
      if (errorTiempo) return reject(new Error('El mensaje no se pudo confirmar. Inténtalo de nuevo.'))
      if (!respuesta?.success) return reject(new Error(respuesta?.message || 'No se pudo enviar el mensaje.'))
      const mensaje = respuesta.data
      setChats((actuales) => {
        const chat = actuales[orderId]
        if (!chat?.mensajes || chat.mensajes.some((m) => m.id === mensaje.id)) return actuales
        return { ...actuales, [orderId]: { ...chat, mensajes: [...chat.mensajes, mensaje] } }
      })
      resolve(mensaje)
    })
  }), [])

  const marcarLeida = useCallback((id) => {
    leerLocal((n) => n.id === id)
    marcarNotificacionLeida(id, token).catch(() => {})
  }, [leerLocal, token])

  const marcarTodas = useCallback(() => {
    leerLocal(() => true)
    marcarNotificacionesLeidas(token).catch(() => {})
  }, [leerLocal, token])

  const valor = useMemo(() => ({
    activo,
    notificaciones: bandeja.items,
    sinLeer: bandeja.sinLeer,
    aviso,
    cerrarAviso: () => setAviso(null),
    marcarLeida,
    marcarTodas,
    chatAbierto,
    abrirChat,
    cerrarChat,
    chats,
    cargarChat,
    enviarMensaje,
  }), [activo, bandeja, aviso, marcarLeida, marcarTodas, chatAbierto, abrirChat, cerrarChat, chats, cargarChat, enviarMensaje])

  return <NotificacionesContext.Provider value={valor}>{children}</NotificacionesContext.Provider>
}

export default NotificacionesProvider
