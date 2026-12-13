import { createContext, useContext } from 'react'

// Valor por defecto: sin proveedor (por ejemplo, en el modo demostración) todo queda inactivo.
export const NotificacionesContext = createContext({
  activo: false,
  notificaciones: [],
  sinLeer: 0,
  aviso: null,
  marcarLeida: () => {},
  marcarTodas: () => {},
  chatAbierto: null,
  abrirChat: () => {},
  cerrarChat: () => {},
  chats: {},
  cargarChat: () => {},
  enviarMensaje: () => Promise.reject(new Error('El chat no está disponible.')),
})

export const useNotificaciones = () => useContext(NotificacionesContext)
