import { useNotificaciones } from '../context/notificaciones'

const ABREN_CHAT = ['NEW_MESSAGE', 'DELIVERY_ASSIGNED']

/** Aviso breve arriba a la derecha cuando llega una notificación nueva. */
function AvisoNotificacion() {
  const { aviso, cerrarAviso, abrirChat, marcarLeida, chatAbierto } = useNotificaciones()
  if (!aviso) return null

  const conChat = aviso.orderId && ABREN_CHAT.includes(aviso.type) && chatAbierto !== aviso.orderId
  const mensaje = aviso.type === 'ORDER_CREATED' ? aviso.message.replace(/ #\d+/, '') : aviso.message

  return (
    <div role="status" className="fixed right-4 top-20 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/15">
      <div className="flex items-start gap-3">
        <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-blue-600" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm font-medium leading-5 text-slate-800">{mensaje}</p>
        <button
          type="button"
          onClick={cerrarAviso}
          aria-label="Cerrar aviso"
          className="-m-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
            <path strokeLinecap="round" d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {conChat && (
        <button
          type="button"
          onClick={() => {
            marcarLeida(aviso.id)
            abrirChat(aviso.orderId)
            cerrarAviso()
          }}
          className="mt-3 w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          Abrir chat
        </button>
      )}
    </div>
  )
}

export default AvisoNotificacion
