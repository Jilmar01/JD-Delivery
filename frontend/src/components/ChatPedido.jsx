import { useEffect, useRef, useState } from 'react'
import { useNotificaciones } from '../context/notificaciones'
import { useNombres } from '../hooks/useNombres'

const MAX_TEXTO = 500
const formatoHora = new Intl.DateTimeFormat('es-EC', { hour: '2-digit', minute: '2-digit' })

/**
 * Chat del pedido entre el cliente y su repartidor (ventana flotante).
 * Se abre cuando el repartidor acepta; al entregar o cancelar queda en solo lectura.
 */
function ChatPedido({ usuario }) {
  const { chatAbierto, cerrarChat, chats, cargarChat, enviarMensaje } = useNotificaciones()
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const lista = useRef(null)
  const campo = useRef(null)

  const chat = chatAbierto ? chats[chatAbierto] : null
  const miId = Number(usuario.id)
  const soyCliente = usuario.rol === 'CLIENTE'
  const otroId = chat ? (soyCliente ? chat.driverId : chat.customerId) : null
  const nombres = useNombres([otroId], usuario.token)
  const rolOtro = soyCliente ? 'Tu repartidor' : 'Tu cliente'
  const nombreOtro = otroId != null ? nombres[otroId] : null
  const abierto = chat?.estado === 'listo' && chat.status === 'OPEN'
  const cantidad = chat?.mensajes?.length ?? 0

  // Siempre muestra el último mensaje
  useEffect(() => {
    if (lista.current) lista.current.scrollTop = lista.current.scrollHeight
  }, [cantidad, chatAbierto])

  useEffect(() => {
    if (!chatAbierto) return undefined
    function escape(evento) {
      if (evento.key === 'Escape') cerrarChat()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [chatAbierto, cerrarChat])

  if (!chatAbierto) return null

  async function enviar(evento) {
    evento.preventDefault()
    const limpio = texto.trim()
    if (!limpio || enviando) return
    setEnviando(true)
    setError('')
    try {
      await enviarMensaje(chatAbierto, limpio)
      setTexto('')
    } catch (err) {
      setError(err.message)
    } finally {
      setEnviando(false)
      campo.current?.focus()
    }
  }

  return (
    <section
      role="dialog"
      aria-label={`Chat del pedido #${chatAbierto}`}
      className="fixed inset-x-3 bottom-3 z-40 flex max-h-[min(34rem,calc(100vh-6rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/20 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[24rem]"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 bg-blue-600 px-4 py-3 text-white">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-bold" aria-hidden="true">
          {(nombreOtro || rolOtro).charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{nombreOtro ? `${rolOtro}: ${nombreOtro}` : rolOtro}</p>
          <p className="text-xs text-blue-100">
            Pedido #{chatAbierto}
            {chat?.estado === 'listo' && (abierto ? ' · en línea por WebSocket' : ' · chat finalizado')}
          </p>
        </div>
        <button
          type="button"
          onClick={cerrarChat}
          aria-label="Cerrar chat"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/90 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
            <path strokeLinecap="round" d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      <div ref={lista} className="min-h-48 flex-1 space-y-2 overflow-y-auto bg-slate-50 px-4 py-4" aria-live="polite">
        {(!chat || chat.estado === 'cargando') && (
          <p className="py-10 text-center text-sm text-slate-500">Cargando la conversación…</p>
        )}
        {chat?.estado === 'sin-chat' && (
          <p className="py-10 text-center text-sm leading-6 text-slate-500">
            El chat se abre cuando un repartidor acepta el pedido.
          </p>
        )}
        {chat?.estado === 'error' && (
          <div className="py-8 text-center">
            <p className="text-sm text-red-700">{chat.error}</p>
            <button
              type="button"
              onClick={() => cargarChat(chatAbierto)}
              className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-white"
            >
              Reintentar
            </button>
          </div>
        )}
        {chat?.estado === 'listo' && cantidad === 0 && (
          <p className="py-10 text-center text-sm leading-6 text-slate-500">
            {abierto
              ? `Escríbele a ${soyCliente ? 'tu repartidor' : 'tu cliente'}: por ejemplo, una referencia para encontrar la dirección.`
              : 'No hubo mensajes en este pedido.'}
          </p>
        )}
        {chat?.estado === 'listo' && chat.mensajes.map((m) => {
          const mio = m.senderId === miId
          return (
            <div key={m.id} className={`flex ${mio ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm leading-5 shadow-sm ${
                  mio ? 'rounded-br-md bg-blue-600 text-white' : 'rounded-bl-md border border-slate-200 bg-white text-slate-800'
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{m.text}</p>
                <p className={`mt-1 text-right text-[11px] ${mio ? 'text-blue-100' : 'text-slate-500'}`}>
                  {formatoHora.format(new Date(m.createdAt))}
                </p>
              </div>
            </div>
          )
        })}
      </div>

      {chat?.estado === 'listo' && !abierto && (
        <p className="border-t border-slate-100 px-4 py-3 text-center text-xs text-slate-500">
          El pedido ya se entregó o se canceló: el chat quedó en solo lectura.
        </p>
      )}

      {abierto && (
        <form onSubmit={enviar} className="border-t border-slate-100 p-3">
          {error && <p role="alert" className="mb-2 text-xs text-red-700">{error}</p>}
          <div className="flex items-end gap-2">
            <label htmlFor="chat-texto" className="sr-only">Mensaje</label>
            <textarea
              id="chat-texto"
              ref={campo}
              rows={1}
              value={texto}
              maxLength={MAX_TEXTO}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) enviar(e)
              }}
              placeholder="Escribe un mensaje…"
              className="max-h-28 min-h-11 flex-1 resize-none rounded-xl border border-slate-300 px-3.5 py-2.5 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 sm:text-sm"
            />
            <button
              type="submit"
              disabled={enviando || !texto.trim()}
              className="h-11 shrink-0 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white transition hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-600/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {enviando ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

export default ChatPedido
