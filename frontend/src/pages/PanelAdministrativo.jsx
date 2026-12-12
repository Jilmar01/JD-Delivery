import { useCallback, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import {
  normalizarEventoPedido,
  obtenerPaginaPedidosAdministrativos,
  obtenerPaginaPedidosParaVistaPrevia,
  WS_URL,
} from '../services/pedidosService'
import { obtenerEntregasPorPedidos } from '../services/entregasService'
import { formatoDuracion } from '../utils/tiempo'
import { etiquetaEstado } from '../utils/estados'
import { useNombres } from '../hooks/useNombres'
import DashboardPedidos from '../components/DashboardPedidos'

const ESTADOS = [
  'PENDIENTE',
  'CONFIRMADO',
  'EN_PREPARACION',
  'EN_CAMINO',
  'ENTREGADO',
  'CANCELADO',
]

const FILTROS = ['TODOS', ...ESTADOS]
const ETIQUETAS_FILTRO = {
  TODOS: 'Todos',
  PENDIENTE: 'Pendiente',
  CONFIRMADO: 'Confirmado',
  EN_PREPARACION: 'En preparación',
  EN_CAMINO: 'En camino',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
}
const EN_PROCESO = ['CONFIRMADO', 'EN_PREPARACION', 'EN_CAMINO']
const PERIODOS = [
  { dias: 7, etiqueta: '7 días' },
  { dias: 30, etiqueta: '30 días' },
  { dias: 90, etiqueta: '90 días' },
]
const DIA_MS = 24 * 60 * 60 * 1000
const inicioDeHoy = () => {
  const fecha = new Date()
  fecha.setHours(0, 0, 0, 0)
  return fecha.getTime()
}
const TAMANO_PAGINA = 5
// Order Service devuelve la lista completa: se carga una vez y se filtra/pagina aquí,
// así el filtro y los contadores abarcan todos los pedidos y no solo la página visible.
const LIMITE_CARGA = 1000

function colorEstadoAdmin(estado) {
  const colores = {
    PENDIENTE: 'bg-amber-100 text-amber-900 ring-amber-200',
    PENDING: 'bg-amber-100 text-amber-900 ring-amber-200',
    CONFIRMADO: 'bg-blue-100 text-blue-900 ring-blue-200',
    CONFIRMED: 'bg-blue-100 text-blue-900 ring-blue-200',
    EN_PREPARACION: 'bg-indigo-100 text-indigo-900 ring-indigo-200',
    PREPARING: 'bg-indigo-100 text-indigo-900 ring-indigo-200',
    EN_CAMINO: 'bg-sky-100 text-sky-900 ring-sky-200',
    IN_TRANSIT: 'bg-sky-100 text-sky-900 ring-sky-200',
    ENTREGADO: 'bg-emerald-600 text-white ring-emerald-700',
    DELIVERED: 'bg-emerald-600 text-white ring-emerald-700',
    CANCELADO: 'bg-red-600 text-white ring-red-700',
    CANCELLED: 'bg-red-600 text-white ring-red-700',
  }

  return colores[estado] || 'bg-slate-100 text-slate-700 ring-slate-200'
}

function mostrarTotal(total) {
  const valor = Number(total)

  if (!Number.isFinite(valor)) {
    return '—'
  }

  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(valor)
}

// Desde que el repartidor recibe el pedido hasta que lo entrega (o hasta ahora, si sigue en curso)
function tiempoDeEntrega(entrega, ahora) {
  if (entrega?.status !== 'loaded' || !entrega.data.assignedAt) return '—'

  const inicio = new Date(entrega.data.assignedAt).getTime()
  if (entrega.data.deliveredAt) {
    return formatoDuracion(new Date(entrega.data.deliveredAt).getTime() - inicio)
  }

  return entrega.data.status === 'CANCELLED'
    ? 'Cancelada'
    : `En curso · ${formatoDuracion(ahora - inicio)}`
}

function PanelAdministrativo({ usuario }) {
  const [pedidos, setPedidos] = useState([])
  const [entregas, setEntregas] = useState({})
  const [filtro, setFiltro] = useState('TODOS')
  const [dias, setDias] = useState(30)
  const [hoy] = useState(inicioDeHoy)
  const [paginaActual, setPaginaActual] = useState(0)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [estadoSocket, setEstadoSocket] = useState(
    usuario.demo ? 'demo' : 'conectando'
  )
  const [ahora, setAhora] = useState(() => Date.now())

  // El tiempo de las entregas en curso avanza cada segundo
  const hayEnCurso = Object.values(entregas).some(
    (e) => e.status === 'loaded' && e.data.assignedAt && !e.data.deliveredAt && e.data.status !== 'CANCELLED'
  )
  useEffect(() => {
    if (!hayEnCurso) return undefined
    const reloj = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(reloj)
  }, [hayEnCurso])

  const cargarEntregas = useCallback(async (listaPedidos) => {
    const token = usuario.demo ? undefined : usuario.token
    const resultados = await obtenerEntregasPorPedidos(listaPedidos, token)

    setEntregas((anteriores) => {
      const siguientes = { ...anteriores }

      for (const resultado of resultados) {
        siguientes[resultado.orderId] = resultado
      }

      return siguientes
    })

    // Current APIs do not expose user names or historical courier locations.
  }, [usuario.demo, usuario.token])

  useEffect(() => {
    let desmontado = false
    let socket
    let inicioSocket
    let versionEventos = 0
    const token = usuario.demo ? undefined : usuario.token

    async function cargarPedidos() {
      const versionInicial = versionEventos

      try {
        const pagina = usuario.demo
          ? await obtenerPaginaPedidosParaVistaPrevia(0, LIMITE_CARGA)
          : await obtenerPaginaPedidosAdministrativos(token, 0, LIMITE_CARGA)

        if (!desmontado) {
          setPedidos((anteriores) => {
            if (versionInicial === versionEventos) return pagina.data

            // Llegaron eventos en vivo durante la carga: se conservan sus versiones.
            const idsActuales = new Set(anteriores.map((pedido) => pedido.id))
            return [
              ...anteriores,
              ...pagina.data.filter((pedido) => !idsActuales.has(pedido.id)),
            ]
          })
          setError('')
        }
      } catch (err) {
        if (!desmontado) {
          setError(err.message || 'No se pudieron cargar los pedidos.')
        }
      } finally {
        if (!desmontado) {
          setCargando(false)
        }
      }
    }

    cargarPedidos()

    if (usuario.demo) {
      return () => {
        desmontado = true
      }
    }

    function aplicarEventoPedido(tipo, datos) {
      if (!['ORDER_CREATED', 'ORDER_UPDATED'].includes(tipo) || !datos) return

      try {
        const pedidoActualizado = normalizarEventoPedido(datos.datos || datos)
        versionEventos += 1
        setPedidos((anteriores) => {
          const yaExiste = anteriores.some((pedido) => pedido.id === pedidoActualizado.id)
          return yaExiste
            ? anteriores.map((pedido) => pedido.id === pedidoActualizado.id ? pedidoActualizado : pedido)
            : [pedidoActualizado, ...anteriores]
        })
        void cargarEntregas([pedidoActualizado])
        setError('')
      } catch (err) {
        setError(err.message || 'No se pudo procesar una actualizacion en tiempo real.')
      }
    }

    socket = io(WS_URL, {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      transports: ['websocket', 'polling'],
      autoConnect: false,
    })
    socket.on('connect', () => {
      if (!desmontado) setEstadoSocket('conectado')
    })
    socket.on('disconnect', () => {
      if (!desmontado) setEstadoSocket('desconectado')
    })
    socket.on('connect_error', (err) => {
      if (!desmontado) setEstadoSocket('desconectado')
      if (err.message === 'INVALID_USER_ROLE') socket.disconnect()
    })
    socket.on('ORDER_CREATED', (datos) => aplicarEventoPedido('ORDER_CREATED', datos))
    socket.on('ORDER_UPDATED', (datos) => aplicarEventoPedido('ORDER_UPDATED', datos))
    inicioSocket = window.setTimeout(() => socket.connect(), 0)

    return () => {
      desmontado = true
      window.clearTimeout(inicioSocket)
      socket?.removeAllListeners()
      socket?.disconnect()
    }
  }, [cargarEntregas, usuario.demo, usuario.token])

  async function recargarPedidos() {
    setCargando(true)
    setPaginaActual(0)

    try {
      const pagina = usuario.demo
        ? await obtenerPaginaPedidosParaVistaPrevia(0, LIMITE_CARGA)
        : await obtenerPaginaPedidosAdministrativos(usuario.token, 0, LIMITE_CARGA)
      setPedidos(pagina.data)
      setEntregas({})
      setError('')
    } catch (err) {
      setError(err.message || 'No se pudieron cargar los pedidos.')
    } finally {
      setCargando(false)
    }
  }

  // Filtros: el periodo y el estado se aplican a las cifras, a los gráficos y a la tabla
  const desde = hoy - (dias - 1) * DIA_MS
  const delPeriodo = pedidos.filter((pedido) => new Date(pedido.createdAt).getTime() >= desde)
  const conteo = (estados) =>
    delPeriodo.filter((pedido) => estados.includes(pedido.estado)).length
  const delEstado = (lista) =>
    filtro === 'TODOS' ? lista : lista.filter((pedido) => pedido.estado === filtro)
  const pedidosVisibles = delEstado(delPeriodo)
  const etiquetaPeriodo = PERIODOS.find((p) => p.dias === dias)?.etiqueta
  const totalPaginas = Math.max(1, Math.ceil(pedidosVisibles.length / TAMANO_PAGINA))
  const pagina = Math.min(paginaActual, totalPaginas - 1)
  const pedidosDeLaPagina = pedidosVisibles.slice(
    pagina * TAMANO_PAGINA,
    (pagina + 1) * TAMANO_PAGINA
  )

  // Las entregas (repartidor y tiempos) se consultan solo para la página visible.
  const idsSinEntrega = pedidosDeLaPagina
    .filter((pedido) => !entregas[pedido.id])
    .map((pedido) => pedido.id)
    .join(',')
  useEffect(() => {
    if (!idsSinEntrega) return undefined

    let cancelado = false
    obtenerEntregasPorPedidos(
      idsSinEntrega.split(',').map((id) => ({ id: Number(id) })),
      usuario.demo ? undefined : usuario.token
    ).then((resultados) => {
      if (cancelado) return
      setEntregas((anteriores) => ({
        ...anteriores,
        ...Object.fromEntries(resultados.map((r) => [r.orderId, r])),
      }))
    })

    return () => {
      cancelado = true
    }
  }, [idsSinEntrega, usuario.demo, usuario.token])

  const nombresUsuarios = useNombres(
    [
      ...pedidosDeLaPagina.map((p) => p.cliente),
      ...pedidosDeLaPagina.map((p) =>
        entregas[p.id]?.status === 'loaded' ? entregas[p.id].data.courierId : null
      ),
    ],
    usuario.demo ? undefined : usuario.token
  )
  return (
    <main className="mx-auto max-w-7xl space-y-7 px-5 py-8 text-slate-900 sm:px-8 sm:py-10">
      <section id="dashboard-admin" className="scroll-mt-28 relative overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-r from-white via-white to-blue-50 p-6 shadow-sm sm:p-8">
        <div className="absolute -right-10 -top-16 h-48 w-48 rounded-full bg-blue-200/40 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">
              Operaciones · Administrador
            </p>
            <h2 className="mt-2 text-2xl font-bold text-slate-950 sm:text-3xl">
              Panel de pedidos
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
              Supervisa los pedidos y sus cambios de estado en tiempo real.
            </p>
          </div>

          {usuario.demo ? (
            <div
              role="status"
              className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800"
            >
              Vista previa · datos desde API
            </div>
          ) : (
            <div
              role="status"
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold ${
                estadoSocket === 'conectado'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  estadoSocket === 'conectado'
                    ? 'bg-emerald-500'
                    : 'bg-amber-500'
                }`}
              />
              {estadoSocket === 'conectado'
                ? 'Actualizaciones en vivo'
                : estadoSocket === 'conectando'
                  ? 'Conectando en tiempo real…'
                  : 'Sin conexión en tiempo real'}
            </div>
          )}
        </div>
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <section
        aria-labelledby="titulo-filtros"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-200/60 sm:px-7"
      >
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <h3 id="titulo-filtros" className="w-full text-sm font-bold uppercase tracking-wider text-slate-500 lg:w-auto lg:self-center">
            Filtros
          </h3>

          <div>
            <p id="etiqueta-periodo" className="mb-1.5 text-xs font-medium text-slate-500">Periodo</p>
            <div className="flex gap-2" role="group" aria-labelledby="etiqueta-periodo">
              {PERIODOS.map((p) => (
                <button
                  key={p.dias}
                  type="button"
                  onClick={() => {
                    setDias(p.dias)
                    setPaginaActual(0)
                  }}
                  aria-pressed={dias === p.dias}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    dias === p.dias
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'
                  }`}
                >
                  {p.etiqueta}
                </button>
              ))}
            </div>
          </div>

          <label className="block text-xs font-medium text-slate-500">
            <span className="mb-1.5 block">Estado</span>
            <select
              aria-label="Filtrar pedidos por estado"
              value={filtro}
              onChange={(evento) => {
                setFiltro(evento.target.value)
                setPaginaActual(0)
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15"
            >
              {FILTROS.map((estado) => (
                <option key={estado} value={estado}>
                  {ETIQUETAS_FILTRO[estado]} (
                  {estado === 'TODOS' ? delPeriodo.length : conteo([estado])})
                </option>
              ))}
            </select>
          </label>

          <div className="ml-auto flex gap-2">
            {(filtro !== 'TODOS' || dias !== 30) && (
              <button
                type="button"
                onClick={() => {
                  setFiltro('TODOS')
                  setDias(30)
                  setPaginaActual(0)
                }}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                Limpiar filtros
              </button>
            )}
            <button
              type="button"
              onClick={recargarPedidos}
              disabled={cargando}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:cursor-wait disabled:opacity-60"
            >
              {cargando ? 'Cargando…' : 'Actualizar'}
            </button>
          </div>
        </div>
      </section>

      <section
        aria-label="Resumen de pedidos"
        className="grid gap-4 sm:grid-cols-3 xl:grid-cols-5"
      >
        {[
          { etiqueta: 'Total de pedidos', valor: delPeriodo.length },
          { etiqueta: 'Pendientes', valor: conteo(['PENDIENTE']) },
          { etiqueta: 'En proceso', valor: conteo(EN_PROCESO) },
          { etiqueta: 'Entregados', valor: conteo(['ENTREGADO']) },
          { etiqueta: 'Cancelados', valor: conteo(['CANCELADO']) },
        ].map((dato) => (
          <article
            key={dato.etiqueta}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-200/60"
          >
            <p className="text-sm text-slate-500">{dato.etiqueta}</p>
            <p className="mt-2 text-3xl font-bold text-slate-950">{dato.valor}</p>
          </article>
        ))}
      </section>

      {pedidos.length > 0 && (
        <DashboardPedidos
          pedidos={delEstado(pedidos)}
          dias={dias}
          token={usuario.demo ? undefined : usuario.token}
        />
      )}

      <section id="pedidos-admin" className="scroll-mt-28 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:px-7">
          <div>
            <h3 className="text-lg font-bold text-slate-950 sm:text-xl">
              Todos los pedidos
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Pedidos de los últimos {etiquetaPeriodo}
              {filtro === 'TODOS' ? '' : ` en estado "${ETIQUETAS_FILTRO[filtro]}"`}.
            </p>
          </div>

        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-4 sm:px-7">
                  Pedido
                </th>
                <th scope="col" className="px-5 py-4">
                  Cliente
                </th>
                <th scope="col" className="px-5 py-4">
                  Estado
                </th>
                <th scope="col" className="px-5 py-4">
                  Repartidor
                </th>
                <th scope="col" className="px-5 py-4">
                  Lugar de entrega
                </th>
                <th scope="col" className="px-5 py-4">
                  Total
                </th>
                <th scope="col" className="px-5 py-4 sm:px-7">
                  Tiempo de entrega
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {cargando && pedidos.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-5 py-12 text-center text-slate-500">
                    Cargando pedidos…
                  </td>
                </tr>
              ) : pedidosDeLaPagina.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-5 py-12 text-center text-slate-500">
                    {pedidos.length === 0
                      ? 'Todavía no hay pedidos registrados.'
                      : 'No hay pedidos que coincidan con los filtros.'}
                  </td>
                </tr>
              ) : (
                pedidosDeLaPagina.map((pedido) => {
                  const entrega = entregas[pedido.id]
                  const nombreCliente = nombresUsuarios[pedido.cliente] ?? `Cliente ${pedido.cliente}`
                  const courierId = entrega?.status === 'loaded' ? entrega.data.courierId : null

                  return (
                    <tr key={pedido.id} className="text-slate-700">
                      <th
                        scope="row"
                        className="whitespace-nowrap px-5 py-4 font-semibold text-slate-950 sm:px-7"
                      >
                        <span className="block">
                          PED-{String(pedido.id).padStart(3, '0')}
                        </span>
                        <span className="mt-1 block text-xs font-normal text-slate-500">
                          {pedido.fecha}
                        </span>
                      </th>
                      <td className="max-w-48 truncate px-5 py-4" title={nombreCliente}>
                        {nombreCliente}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">
                        <span
                          className={`inline-flex rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset ${colorEstadoAdmin(pedido.estado)}`}
                        >
                          {etiquetaEstado(pedido.estado)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">
                        {courierId
                          ? nombresUsuarios[courierId] ?? `Repartidor ${courierId}`
                          : 'Sin asignar'}
                      </td>
                      <td
                        className="max-w-64 truncate px-5 py-4"
                        title={pedido.direccion || entrega?.data?.deliveryAddress || ''}
                      >
                        {pedido.direccion || entrega?.data?.deliveryAddress || '—'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">
                        {mostrarTotal(pedido.total)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 font-semibold tabular-nums sm:px-7">
                        {tiempoDeEntrega(entrega, ahora)}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500 sm:px-7">
          Mostrando {pedidosDeLaPagina.length} de {pedidosVisibles.length}
          {filtro === 'TODOS' ? ' pedidos' : ` pedidos en estado "${ETIQUETAS_FILTRO[filtro]}"`} · El
          estado y las horas se actualizan en vivo.
        </div>

        {totalPaginas > 1 && (
          <nav
            aria-label="Paginación de pedidos"
            className="flex items-center justify-center gap-3 border-t border-slate-200 px-5 py-4"
          >
            <button
              type="button"
              onClick={() => setPaginaActual(Math.max(0, pagina - 1))}
              disabled={pagina === 0 || cargando}
              aria-label="Ver pedidos anteriores"
              title="Ver pedidos anteriores"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-lg font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span aria-hidden="true">&lt;</span>
            </button>
            <span className="min-w-20 text-center text-xs text-slate-500">
              Página {pagina + 1} de {totalPaginas}
            </span>
            <button
              type="button"
              onClick={() => setPaginaActual(Math.min(totalPaginas - 1, pagina + 1))}
              disabled={pagina >= totalPaginas - 1 || cargando}
              aria-label="Ver siguientes pedidos"
              title="Ver siguientes pedidos"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-lg font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span aria-hidden="true">&gt;</span>
            </button>
          </nav>
        )}
      </section>
    </main>
  )
}

export default PanelAdministrativo
