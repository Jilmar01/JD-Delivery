import { useEffect, useRef, useState } from 'react'
import { useNotificaciones } from '../context/notificaciones'

// Icono y color de cada tipo de aviso
const TIPOS = {
  ORDER_CREATED: { icono: 'M12 3a6 6 0 0 0-6 6c0 5-2 6-2 6h16s-2-1-2-6a6 6 0 0 0-6-6Zm-2 15a2 2 0 0 0 4 0', color: 'bg-blue-50 text-blue-700' },
  DELIVERY_ASSIGNED: { icono: 'm5 12 4.5 4.5L19 7', color: 'bg-emerald-50 text-emerald-700' },
  DELIVERY_UPDATED: { icono: 'M3 7h11v9H3zM14 10h4l3 3v3h-7z', color: 'bg-violet-50 text-violet-700' },
  DELIVERY_COMPLETED: { icono: 'M20 7 9 18l-5-5', color: 'bg-emerald-50 text-emerald-700' },
  ORDER_CANCELLED: { icono: 'm6 6 12 12M18 6 6 18', color: 'bg-red-50 text-red-700' },
  NEW_MESSAGE: { icono: 'M4 5h16v11H8l-4 4z', color: 'bg-amber-50 text-amber-700' },
}
const TIPO_GENERICO = { icono: 'M12 8v5m0 3h.01', color: 'bg-slate-100 text-slate-600' }

// Los avisos con chat abren la conversación del pedido al tocarlos
const ABREN_CHAT = ['NEW_MESSAGE', 'DELIVERY_ASSIGNED']

const formatoHora = new Intl.DateTimeFormat('es-EC', { hour: '2-digit', minute: '2-digit' })
const formatoFecha = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short' })

function hace(fecha, ahora) {
  const segundos = Math.max(0, Math.round((ahora - new Date(fecha).getTime()) / 1000))
  if (segundos < 60) return 'ahora'
  if (segundos < 3600) return `hace ${Math.floor(segundos / 60)} min`
  const dia = new Date(fecha)
  return new Date(ahora).toDateString() === dia.toDateString()
    ? formatoHora.format(dia)
    : `${formatoFecha.format(dia)}, ${formatoHora.format(dia)}`
}

function Icono({ ruta, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={ruta} />
    </svg>
  )
}

function CampanaNotificaciones() {
  const { activo, notificaciones, sinLeer, marcarLeida, marcarTodas, abrirChat } = useNotificaciones()
  const [abierta, setAbierta] = useState(false)
  const [ahora, setAhora] = useState(() => Date.now())
  const contenedor = useRef(null)

  useEffect(() => {
    if (!abierta) return undefined
    const reloj = setInterval(() => setAhora(Date.now()), 30000)
    function fuera(evento) {
      if (!contenedor.current?.contains(evento.target)) setAbierta(false)
    }
    function escape(evento) {
      if (evento.key === 'Escape') setAbierta(false)
    }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      clearInterval(reloj)
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [abierta])

  function alternar() {
    setAhora(Date.now())
    setAbierta((valor) => !valor)
  }

  function elegir(notificacion) {
    if (!notificacion.read) marcarLeida(notificacion.id)
    if (notificacion.orderId && ABREN_CHAT.includes(notificacion.type)) {
      abrirChat(notificacion.orderId)
      setAbierta(false)
    }
  }

  const etiqueta = sinLeer > 0 ? `Notificaciones, ${sinLeer} sin leer` : 'Notificaciones'

  return (
    <div className="relative" ref={contenedor}>
      <button
        type="button"
        aria-label={etiqueta}
        aria-expanded={abierta}
        aria-haspopup="dialog"
        onClick={alternar}
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-lg transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${abierta ? 'bg-slate-100 text-blue-700' : 'text-slate-600'}`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={`h-5 w-5 ${sinLeer > 0 ? 'origin-top motion-safe:animate-[campana_1.2s_ease-in-out]' : ''}`} key={sinLeer} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
        </svg>
        {sinLeer > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white">
            {sinLeer > 9 ? '9+' : sinLeer}
          </span>
        )}
      </button>

      {abierta && (
        <div
          role="dialog"
          aria-label="Notificaciones"
          className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-bold text-slate-900">Notificaciones</p>
            {sinLeer > 0 && (
              <button
                type="button"
                onClick={marcarTodas}
                className="rounded-md px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                Marcar todas como leídas
              </button>
            )}
          </div>

          {!activo || notificaciones.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">
              {activo ? 'No tienes notificaciones todavía.' : 'Las notificaciones son para clientes y repartidores.'}
            </p>
          ) : (
            <ul className="max-h-[26rem] divide-y divide-slate-100 overflow-y-auto">
              {notificaciones.map((n) => {
                const tipo = TIPOS[n.type] || TIPO_GENERICO
                const conChat = n.orderId && ABREN_CHAT.includes(n.type)
                const mensaje = n.type === 'ORDER_CREATED' ? n.message.replace(/ #\d+/, '') : n.message
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => elegir(n)}
                      className={`flex w-full gap-3 px-4 py-3 text-left transition hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none ${n.read ? '' : 'bg-blue-50/40'}`}
                    >
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tipo.color}`}>
                        <Icono ruta={tipo.icono} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm leading-5 ${n.read ? 'text-slate-600' : 'font-semibold text-slate-900'}`}>
                          {mensaje}
                        </span>
                        <span className="mt-1 block text-xs text-slate-500">
                          {hace(n.createdAt, ahora)}
                          {conChat && <span className="font-semibold text-blue-700"> · Abrir chat</span>}
                        </span>
                      </span>
                      {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-label="Sin leer" />}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

export default CampanaNotificaciones
