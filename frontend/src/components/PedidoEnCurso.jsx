import { useEffect, useState } from 'react'
import ProductosPedido from './ProductosPedido'
import TiempoEntrega from './TiempoEntrega'
import MapaSeguimiento from './MapaSeguimiento'
import { formatoMoneda } from '../utils/catalogo'
import { ESTADOS_PROGRESO_PEDIDO, etiquetaEstado } from '../utils/estados'
import { useNotificaciones } from '../context/notificaciones'

const MENSAJES = {
  PENDING: 'Estamos buscando al repartidor más cercano para tu pedido.',
  CONFIRMED: 'Un repartidor aceptó tu pedido y va a recogerlo.',
  PREPARING: 'Tu pedido se está preparando.',
  IN_TRANSIT: 'El repartidor ya salió con tu pedido.',
}

const ESTADOS_CANCELABLES = ['PENDING', 'CONFIRMED', 'PREPARING', 'IN_TRANSIT']
// Con repartidor asignado ya se puede chatear con él
const ESTADOS_CON_CHAT = ['CONFIRMED', 'PREPARING', 'IN_TRANSIT']

/** El pedido que el cliente tiene en progreso, con sus productos, etapas y tiempo. */
function PedidoEnCurso({
  pedido,
  asignacion,
  nombreRepartidor,
  ubicacionRepartidor,
  sinRepartidor,
  alBuscarRepartidor,
  alCancelar,
}) {
  const [ahora, setAhora] = useState(() => Date.now())
  const [confirmando, setConfirmando] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [buscandoDeNuevo, setBuscandoDeNuevo] = useState(false)
  const [errorBusqueda, setErrorBusqueda] = useState('')
  const { activo: chatDisponible, abrirChat } = useNotificaciones()

  const estadoVisible = pedido.estado || (asignacion ? 'CONFIRMED' : 'PENDING')
  const asignadoEn = pedido.asignadoEn ?? (
    asignacion?.assignedAt ? new Date(asignacion.assignedAt).getTime() : null
  )
  const enCurso = Boolean(asignadoEn) && estadoVisible !== 'DELIVERED'
  const indiceActual = ESTADOS_PROGRESO_PEDIDO.indexOf(estadoVisible)
  const pendiente = estadoVisible === 'PENDING'
  // Un solo mapa durante todo el pedido: desde que se busca repartidor hasta que llega
  const mostrarMapa = ['PENDING', 'CONFIRMED', 'PREPARING', 'IN_TRANSIT'].includes(estadoVisible) &&
    Number.isFinite(Number(pedido.lat)) && Number.isFinite(Number(pedido.lng))
  // El cliente puede cancelar mientras el pedido siga en progreso: si el repartidor ya lo aceptó
  // y no llega, es la salida para no quedar esperando indefinidamente
  const cancelable = ESTADOS_CANCELABLES.includes(estadoVisible)

  useEffect(() => {
    if (!enCurso) return undefined
    const reloj = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(reloj)
  }, [enCurso])

  async function cancelar() {
    setCancelando(true)
    try {
      await alCancelar(pedido)
    } finally {
      setCancelando(false)
      setConfirmando(false)
    }
  }

  async function buscarDeNuevo() {
    setBuscandoDeNuevo(true)
    setErrorBusqueda('')
    try {
      await alBuscarRepartidor(pedido)
    } catch (error) {
      setErrorBusqueda(error.message || 'No se pudo reiniciar la búsqueda.')
    } finally {
      setBuscandoDeNuevo(false)
    }
  }

  return (
    <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm shadow-slate-200/70">
      <div className="bg-gradient-to-r from-[#0B2A50] to-[#0B1D38] px-5 py-4 text-white sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-300">
              Pedido #{pedido.id}
            </p>
            <p className="mt-1 text-sm text-blue-50/80">
              {asignacion && estadoVisible === 'CONFIRMED'
                ? `El repartidor ${nombreRepartidor ?? `#${asignacion.driverId}`} aceptó tu pedido.`
                : MENSAJES[estadoVisible]}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold ring-1 ring-white/20">
              {etiquetaEstado(estadoVisible)}
            </span>
            <span className="text-lg font-bold">{formatoMoneda.format(pedido.total)}</span>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-5 sm:p-7">
        <ProductosPedido pedido={pedido} grande />

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Se entrega en
          </p>
          <p className="mt-1 break-words text-sm leading-6 text-slate-800">{pedido.direccion}</p>
        </div>

        {mostrarMapa && (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Seguimiento en el mapa
            </p>
            <MapaSeguimiento
              destino={{ lat: Number(pedido.lat), lng: Number(pedido.lng) }}
              repartidor={pendiente ? null : ubicacionRepartidor ?? null}
              direccion={pedido.direccion}
              buscando={pendiente && !sinRepartidor}
            />
          </div>
        )}

        {sinRepartidor && pendiente && (
          <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">
              No encontramos un repartidor disponible para este pedido.
            </p>
            <button
              type="button"
              onClick={buscarDeNuevo}
              disabled={buscandoDeNuevo}
              className="mt-3 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60"
            >
              {buscandoDeNuevo ? 'Buscando…' : 'Buscar repartidor de nuevo'}
            </button>
            {errorBusqueda && <p role="alert" className="mt-2 text-sm text-red-700">{errorBusqueda}</p>}
          </div>
        )}
        {!sinRepartidor && pedido.searchStatus === 'OFFER_EXPIRED' && pendiente && (
          <div role="status" className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
            <p className="text-sm font-semibold text-blue-900">
              Una oferta venció. Seguimos buscando otro repartidor.
            </p>
          </div>
        )}

        <div>
          <ol
            aria-label={`Progreso del pedido: ${etiquetaEstado(estadoVisible)}`}
            className="grid grid-cols-5 gap-2"
          >
            {ESTADOS_PROGRESO_PEDIDO.map((estado, indice) => {
              const completado = indiceActual >= 0 && indice <= indiceActual
              return (
                <li key={estado} className="min-w-0 text-center">
                  <span
                    className={`mx-auto block h-2 rounded-full ${completado ? 'bg-blue-600' : 'bg-slate-200'}`}
                  />
                  <span
                    className={`mt-2 block break-words text-[10px] font-semibold leading-4 sm:text-xs ${
                      indice === indiceActual
                        ? 'text-blue-800'
                        : completado
                          ? 'text-slate-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {etiquetaEstado(estado)}
                  </span>
                </li>
              )
            })}
          </ol>
          <TiempoEntrega pedido={{ ...pedido, estado: estadoVisible, asignadoEn }} ahora={ahora} />
        </div>

        {chatDisponible && ESTADOS_CON_CHAT.includes(estadoVisible) && (
          <button
            type="button"
            onClick={() => abrirChat(pedido.id)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 focus:outline-none focus:ring-4 focus:ring-blue-500/15 sm:w-auto"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 5h16v11H8l-4 4z" />
            </svg>
            Chatear con {nombreRepartidor || 'el repartidor'}
          </button>
        )}

        {cancelable && (
          <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
            {pendiente ? (
              <p className="text-sm text-slate-600">
                {sinRepartidor
                  ? 'Puedes volver a buscar repartidor o cancelar el pedido.'
                  : 'Te avisaremos aquí mismo cuando un repartidor acepte tu pedido.'}
              </p>
            ) : (
              <p className="text-sm text-slate-600">¿No te ha llegado tu pedido? Puedes cancelarlo.</p>
            )}

            {confirmando ? (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirmar cancelación">
                <span className="text-sm font-medium text-slate-700">
                  {pendiente ? '¿Cancelar este pedido?' : '¿Cancelar este pedido? El repartidor dejará de tenerlo asignado.'}
                </span>
                <button
                  type="button"
                  onClick={cancelar}
                  disabled={cancelando}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
                >
                  {cancelando ? 'Cancelando…' : 'Sí, cancelar'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmando(false)}
                  disabled={cancelando}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmando(true)}
                className="rounded-xl border border-red-200 px-5 py-3 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus:outline-none focus:ring-4 focus:ring-red-500/15"
              >
                Cancelar pedido
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  )
}

export default PedidoEnCurso
