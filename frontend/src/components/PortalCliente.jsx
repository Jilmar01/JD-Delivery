
import { useCallback, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import FormularioPedido from './FormularioPedido'
import ListaPedidos from './ListaPedidos'
import PedidoEnCurso from './PedidoEnCurso'
import { useNombres } from '../hooks/useNombres'
import ModalPago from './ModalPago'
import CarritoLateral from './CarritoLateral'
import { agregarTiemposDeEntrega } from '../services/entregasService'
import { cancelarPedido, crearPedido, obtenerPedidosCliente } from '../services/pedidosService'
import { CATEGORIAS, COMIDAS_DEMO, formatoMoneda } from '../utils/catalogo'
import { useCatalogo } from '../hooks/useCatalogo'

// Cada opción del encabezado es una vista propia del portal
const VISTAS = ['inicio', 'pedidos', 'historial', 'ubicacion']

// Título de cada vista del portal
function EncabezadoVista({ antetitulo, titulo, detalle, children }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">{antetitulo}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{titulo}</h1>
        {detalle && <p className="mt-1 text-sm text-slate-500">{detalle}</p>}
      </div>
      {children}
    </div>
  )
}

function PortalCliente({ usuario, alCerrarSesion, headerSection, onHeaderSectionChange }) {
  const [pedidos, setPedidos] = useState([])
  const [cantidadesCarrito, setCantidadesCarrito] = useState({})
  const [direccion, setDireccion] = useState('')
  const [ubicacion, setUbicacion] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const [asignaciones, setAsignaciones] = useState({})
  // Última ubicación recibida del repartidor de cada pedido: { [orderId]: { lat, lng } }
  const [ubicacionesRepartidor, setUbicacionesRepartidor] = useState({})
  const [estadosEntrega, setEstadosEntrega] = useState({})
  const socketRef = useRef(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [categoriaActiva, setCategoriaActiva] = useState('todas')
  const [pagoAbierto, setPagoAbierto] = useState(false)
  const [errorPago, setErrorPago] = useState('')
  const [carritoAbierto, setCarritoAbierto] = useState(false)
  const customerId = String(usuario.id ?? '')
  const sinSesion = !usuario.token || !customerId

  // La vista la decide el encabezado (Inicio, Mis pedidos, Historial, Ubicación de entrega)
  const vista = VISTAS.includes(headerSection) ? headerSection : 'inicio'
  const irA = (destino) => onHeaderSectionChange?.(destino)
  const cerrarCarrito = useCallback(() => setCarritoAbierto(false), [])

  // Cada vista empieza arriba
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [vista])

  function cambiarCantidad(comida, cambio) {
    setError('')
    setCantidadesCarrito((cantidades) => {
      const cantidadActual = cantidades[comida.idLocal] || 0
      const nuevaCantidad = Math.max(0, cantidadActual + cambio)

      if (nuevaCantidad === 0) {
        const restantes = { ...cantidades }
        delete restantes[comida.idLocal]
        return restantes
      }

      return { ...cantidades, [comida.idLocal]: nuevaCantidad }
    })
  }

  // Catálogo real: ids, precios y stock de la tabla products + costo de envío
  const catalogo = useCatalogo(usuario.token)
  const comidas = catalogo.comidas

  const productosSeleccionados = comidas
    .map((comida) => ({
      ...comida,
      cantidad: cantidadesCarrito[comida.idLocal] || 0,
    }))
    .filter((comida) => comida.cantidad > 0)
  const subtotalCarritoCentavos = productosSeleccionados.reduce(
    (total, comida) =>
      total + Math.round(comida.precioDemo * 100) * comida.cantidad,
    0
  )
  // Total a pagar = productos + envío (el envío es para el repartidor)
  const envioCentavos = productosSeleccionados.length > 0 ? catalogo.envioCentavos : 0
  const totalCarritoCentavos = subtotalCarritoCentavos + envioCentavos

  // Refresca los pedidos cada 5 s para ver cuándo lo asignan y lo entregan
  useEffect(() => {
    const refresco = setInterval(() => setVersion((v) => v + 1), 5000)
    return () => clearInterval(refresco)
  }, [])

  useEffect(() => {
    if (usuario.modoDemostracion || sinSesion) return undefined

    const socket = io(import.meta.env.VITE_WEBSOCKET_URL || 'http://localhost:4321', {
      autoConnect: false,
      auth: { token: usuario.token },
      transports: ['polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000,
    })
    socketRef.current = socket;

    socket.on('DRIVER_ASSIGNED', (assignment) => {
      const orderId = Number(assignment?.orderId)
      if (!Number.isSafeInteger(orderId) || orderId <= 0) return

      setAsignaciones((actuales) => ({
        ...actuales,
        [orderId]: assignment,
      }))
      setEstadosEntrega((actuales) => ({
        ...actuales,
        [orderId]: {
          ...actuales[orderId],
          status: actuales[orderId]?.status === 'PENDING'
            ? 'CONFIRMED'
            : actuales[orderId]?.status,
          searchStatus: 'ASSIGNED'
        }
      }))
    })

    socket.on('DRIVER_LOCATION_UPDATED', (datos) => {
      const orderId = Number(datos?.orderId)
      const lat = Number(datos?.lat)
      const lng = Number(datos?.lng)
      if (!Number.isSafeInteger(orderId) || !Number.isFinite(lat) || !Number.isFinite(lng)) return

      setUbicacionesRepartidor((actuales) => ({ ...actuales, [orderId]: { lat, lng } }))
    })

    socket.on('ORDER_STATUS_UPDATED', (update, acknowledge) => {
      const orderId = Number(update?.orderId)
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        acknowledge?.({ success: false })
        return
      }

      setEstadosEntrega((actuales) => {
        const estadoActual = actuales[orderId]?.searchStatus
        if (
          estadoActual === 'NO_DRIVERS_AVAILABLE' &&
          update?.searchStatus === 'OFFER_EXPIRED'
        ) {
          return actuales
        }

        return { ...actuales, [orderId]: update }
      })

      acknowledge?.({ success: true })
    })

    socket.connect()

    return () => {
      socket.removeAllListeners()
      socket.disconnect()
      if (socketRef.current === socket) socketRef.current = null
    }
  }, [sinSesion, usuario.modoDemostracion, usuario.token])

  // Recupera el aviso terminal por HTTP si la sesión Socket.IO se desconectó.
  useEffect(() => {
    if (usuario.modoDemostracion || sinSesion) return undefined

    let activo = true
    const socketHttpUrl = import.meta.env.VITE_WEBSOCKET_URL || 'http://localhost:4321'
      .replace(/^ws:/, 'http:')
      .replace(/^wss:/, 'https:')
    const consultarAvisosPendientes = async () => {
      const pendientes = pedidos.filter((pedido) =>
        (pedido.estado === 'PENDING' || pedido.status === 'PENDING') &&
        !asignaciones[Number(pedido.id)]
      )

      await Promise.all(pendientes.map(async (pedido) => {
        try {
          const response = await fetch(
            `${socketHttpUrl}/api/customer/orders/${pedido.id}/search-status`,
            { headers: { Authorization: `Bearer ${usuario.token}` } }
          )
          if (!response.ok) return

          const result = await response.json()
          const update = result?.data
          if (!activo || !update?.searchStatus) return

          setEstadosEntrega((actuales) => {
            if (
              actuales[Number(pedido.id)]?.searchStatus === 'NO_DRIVERS_AVAILABLE' &&
              update.searchStatus === 'OFFER_EXPIRED'
            ) return actuales

            return { ...actuales, [Number(pedido.id)]: update }
          })
        } catch {
          // El aviso también puede llegar por Socket.IO al reconectar.
        }
      }))
    }

    consultarAvisosPendientes()
    const interval = setInterval(consultarAvisosPendientes, 2000)

    return () => {
      activo = false
      clearInterval(interval)
    }
  }, [asignaciones, pedidos, sinSesion, usuario.modoDemostracion, usuario.token])

  // Cada cambio de "version" vuelve a consultar los pedidos (p. ej. tras crear uno)
  useEffect(() => {
    let activo = true

    async function cargar() {
      if (usuario.modoDemostracion || sinSesion) return

      try {
        const datos = await obtenerPedidosCliente(customerId, usuario.token)
        // Si delivery-service no responde, se muestran los pedidos sin tiempos
        const conTiempos = await agregarTiemposDeEntrega(datos, usuario.token).catch(() => datos)
        if (activo) setPedidos(conTiempos)
      } catch (error) {
        if (!activo) return
        setError(error.message || 'No se pudieron cargar los pedidos.')
        if (error.status === 401) alCerrarSesion(error.message)
      }
    }

    cargar().finally(() => {
      if (activo) setCargando(false)
    })
    return () => {
      activo = false
    }
  }, [alCerrarSesion, customerId, sinSesion, usuario.modoDemostracion, usuario.token, version])

  // Antes de abrir la ventana de pago se comprueba que haya dirección y productos
  function abrirPago() {
    setError('')
    setErrorPago('')

    if (!catalogo.listo) {
      setError(catalogo.error || 'Estamos cargando el catálogo, intenta de nuevo en un momento.')
      return
    }

    if (!ubicacion || !direccion.trim() || direccion.startsWith('Buscando')) {
      setError('Elige el punto de entrega en el mapa y espera a que se complete la dirección.')
      return
    }

    if (productosSeleccionados.length === 0) {
      setError('Agrega al menos un producto al carrito.')
      return
    }

    setCarritoAbierto(false)
    setPagoAbierto(true)
  }

  async function pagarPedido() {
    setErrorPago('')
    setEnviando(true)
    try {
      const { pedido } = await crearPedido(
        {
          customerId,
          direccion: direccion.trim(),
          lat: ubicacion.lat,
          lng: ubicacion.lng,
          total: totalCarritoCentavos / 100,
          productos: productosSeleccionados.map((comida) => ({
            productId: comida.productId,
            cantidad: comida.cantidad,
          })),
        },
        usuario.token
      )
      // El pedido aparece de inmediato en "Mis pedidos", con su mapa de búsqueda.
      // La dirección se conserva para el próximo pedido.
      setPedidos((actuales) => [pedido, ...actuales.filter((p) => Number(p.id) !== Number(pedido.id))])
      setCantidadesCarrito({})
      setPagoAbierto(false)
      irA('pedidos')
      setVersion((v) => v + 1)
    } catch (error) {
      setErrorPago(error.message || 'No se pudo registrar el pedido.')
      if (error.status === 401) alCerrarSesion(error.message)
    } finally {
      setEnviando(false)
    }
  }

  const productosVisibles =
    categoriaActiva === 'todas'
      ? comidas
      : comidas.filter((comida) => comida.categoria === categoriaActiva)
  const categoriaElegida = CATEGORIAS.find((c) => c.id === categoriaActiva)

  const pedidosVisibles = pedidos.map((pedido) => {
    const orderId = Number(pedido.id)
    const asignacion = asignaciones[orderId]
    const actualizacion = estadosEntrega[orderId]

    return {
      ...pedido,
      estado: pedido.estado === 'CANCELLED'
        ? 'CANCELLED'
        : asignacion && (!actualizacion?.status || actualizacion.status === 'PENDING')
          ? 'CONFIRMED'
          : actualizacion?.status || pedido.estado,
      searchStatus: asignacion ? undefined : actualizacion?.searchStatus,
      repartidorId: asignacion?.driverId ?? pedido.repartidorId,
      asignadoEn: pedido.asignadoEn || (
        asignacion?.assignedAt ? new Date(asignacion.assignedAt).getTime() : null
      ),
      iniciadoEn: actualizacion?.startedAt
        ? new Date(actualizacion.startedAt).getTime()
        : pedido.iniciadoEn,
      entregadoEn: actualizacion?.deliveredAt
        ? new Date(actualizacion.deliveredAt).getTime()
        : pedido.entregadoEn,
    }
  })
  const enProgreso = pedidosVisibles.filter((p) => p.estado !== 'DELIVERED' && p.estado !== 'CANCELLED')
  const historial = pedidosVisibles.filter((p) => p.estado === 'DELIVERED' || p.estado === 'CANCELLED')
  const nombresRepartidor = useNombres(
    [...Object.values(asignaciones).map((a) => a?.driverId), ...pedidosVisibles.map((p) => p.repartidorId)],
    usuario.token
  )
  const nombreDeRepartidor = (id) => (id == null ? null : nombresRepartidor[id] ?? `#${id}`)
  async function cancelarDesdeTarjeta(pedido) {
    try {
      await cancelarPedido(pedido.id, usuario.token)
      setVersion((v) => v + 1)
    } catch (error) {
      setError(error.message || 'No se pudo cancelar el pedido.')
    }
  }

  function buscarRepartidorDeNuevo(pedido) {
    const socket = socketRef.current
    if (!socket?.connected) {
      return Promise.reject(new Error('No hay conexión con el servidor en tiempo real.'))
    }

    return new Promise((resolve, reject) => {
      socket.emit('RETRY_ORDER_SEARCH', { orderId: Number(pedido.id) }, (result) => {
        if (!result?.success) {
          reject(new Error(result?.message || 'No se pudo reiniciar la búsqueda.'))
          return
        }

        setEstadosEntrega((actuales) => ({
          ...actuales,
          [Number(pedido.id)]: {
            ...actuales[Number(pedido.id)],
            status: 'PENDING',
            searchStatus: 'SEARCHING'
          }
        }))
        setError('')
        resolve()
      })
    })
  }

  const nombreCorto = usuario.nombre?.trim().split(/\s+/)[0] || 'cliente'

  const cantidadEnCarrito = productosSeleccionados.reduce((n, p) => n + p.cantidad, 0)
  const entregados = historial.filter((p) => p.estado === 'DELIVERED').length
  const cancelados = historial.length - entregados

  const avisoError = error && (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-5 text-red-700">
      {error}
    </p>
  )

  const avisoSinSesion = (
    <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      No hay una sesión autenticada para consultar pedidos.
    </p>
  )

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-7 sm:space-y-10 sm:px-8 sm:py-10">
        {vista === 'inicio' && (
          <>
            <EncabezadoVista
              antetitulo="J&D Delivery"
              titulo={`Hola, ${nombreCorto}. ¿Qué se te antoja hoy?`}
              detalle="Elige tus productos y ábrelos en el carrito para pedir."
            >
              {enProgreso.length > 0 && (
                <button
                  type="button"
                  onClick={() => irA('pedidos')}
                  className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 shadow-sm transition hover:bg-amber-100 focus:outline-none focus:ring-4 focus:ring-amber-500/20"
                >
                  Tienes {enProgreso.length} {enProgreso.length === 1 ? 'pedido' : 'pedidos'} en progreso →
                </button>
              )}
            </EncabezadoVista>

        <section aria-labelledby="categorias-titulo" className="space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">
              Todo el menú
            </p>
            <h2
              id="categorias-titulo"
              className="mt-1 text-xl font-bold tracking-tight text-slate-950 sm:text-2xl"
            >
              Explora por categoría
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Categorías de comida"
            className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-10"
          >
            {[{ id: 'todas', nombre: 'Todo' }, ...CATEGORIAS].map((categoria) => {
              const activa = categoriaActiva === categoria.id
              return (
                <button
                  key={categoria.id}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  onClick={() => setCategoriaActiva(categoria.id)}
                  className={`group overflow-hidden rounded-2xl border bg-white text-center shadow-sm shadow-slate-200/50 transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-4 focus:ring-blue-600/15 ${
                    activa ? 'border-blue-600 ring-2 ring-blue-600/20' : 'border-slate-200'
                  }`}
                >
                  {categoria.imagen ? (
                    <img
                      src={categoria.imagen}
                      alt=""
                      loading="lazy"
                      className="h-20 w-full object-cover transition duration-300 group-hover:scale-105 sm:h-24"
                    />
                  ) : (
                    <span className="flex h-20 items-center justify-center bg-gradient-to-br from-[#0B2A50] to-[#1D4ED8] text-lg font-bold text-white sm:h-24">
                      Todo
                    </span>
                  )}
                  <span
                    className={`block px-1.5 py-2.5 text-xs font-semibold leading-4 sm:text-sm ${
                      activa ? 'text-blue-800' : 'text-slate-800'
                    }`}
                  >
                    {categoria.nombre}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section aria-labelledby="inspiracion-titulo">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="inspiracion-titulo"
                className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl"
              >
                {categoriaElegida ? categoriaElegida.nombre : 'Todos los productos'}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {productosVisibles.length} productos · agrega los que quieras a tu pedido
              </p>
            </div>
            <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800">
              Envío {formatoMoneda.format(catalogo.envioCentavos / 100)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {productosVisibles.map((comida) => (
              <article
                key={comida.idLocal}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/50"
              >
                <img
                  src={comida.imagen}
                  alt={comida.alt}
                  loading="lazy"
                  className="h-32 w-full object-cover sm:h-36"
                />
                <div className="p-3">
                  <h3 className="text-sm font-semibold text-slate-800">{comida.nombre}</h3>
                  <p className="mt-1 text-sm font-semibold text-blue-700">
                    {formatoMoneda.format(comida.precioDemo)}
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => cambiarCantidad(comida, -1)}
                      disabled={!cantidadesCarrito[comida.idLocal]}
                      aria-label={`Disminuir cantidad de ${comida.nombre}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-lg font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      −
                    </button>
                    <span
                      aria-live="polite"
                      aria-label={`Cantidad de ${comida.nombre}`}
                      className="min-w-6 text-center text-sm font-semibold text-slate-800"
                    >
                      {cantidadesCarrito[comida.idLocal] || 0}
                    </span>
                    <button
                      type="button"
                      onClick={() => cambiarCantidad(comida, 1)}
                      disabled={(cantidadesCarrito[comida.idLocal] || 0) >= (comida.stock ?? Infinity)}
                      aria-label={`Aumentar cantidad de ${comida.nombre}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-lg font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>

        </section>

            {avisoError}
          </>
        )}

        {vista === 'pedidos' && (
          <section aria-labelledby="progreso-titulo" className="space-y-5">
            <EncabezadoVista
              antetitulo="Ahora mismo"
              titulo={<span id="progreso-titulo">Mis pedidos en progreso</span>}
              detalle="Sigue en el mapa la búsqueda del repartidor y el viaje de tu pedido."
            />

            {sinSesion ? (
              avisoSinSesion
            ) : enProgreso.length > 0 ? (
              enProgreso.map((pedido) => (
                <PedidoEnCurso
                  key={pedido.id}
                  pedido={pedido}
                  asignacion={asignaciones[Number(pedido.id)]}
                  nombreRepartidor={nombreDeRepartidor(asignaciones[Number(pedido.id)]?.driverId)}
                  ubicacionRepartidor={ubicacionesRepartidor[Number(pedido.id)]}
                  sinRepartidor={pedido.searchStatus === 'NO_DRIVERS_AVAILABLE'}
                  alBuscarRepartidor={buscarRepartidorDeNuevo}
                  alCancelar={cancelarDesdeTarjeta}
                />
              ))
            ) : (
              <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-slate-300 bg-white p-6 text-center sm:flex-row sm:text-left">
                <div className="flex -space-x-3">
                  {COMIDAS_DEMO.slice(0, 3).map((comida) => (
                    <img
                      key={comida.idLocal}
                      src={comida.imagen}
                      alt=""
                      className="h-16 w-16 rounded-2xl object-cover ring-4 ring-white"
                    />
                  ))}
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-slate-900">
                    {cargando ? 'Buscando tus pedidos…' : 'No tienes ningún pedido en progreso'}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Cuando hagas un pedido lo verás aquí con su mapa de seguimiento.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => irA('inicio')}
                  className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus:outline-none focus:ring-4 focus:ring-blue-600/20"
                >
                  Ver productos
                </button>
              </div>
            )}

            {avisoError}
          </section>
        )}

        {vista === 'historial' && (
          <section aria-labelledby="historial-titulo" className="space-y-5">
            <EncabezadoVista
              antetitulo="Tu actividad"
              titulo={<span id="historial-titulo">Historial de pedidos</span>}
              detalle="Tus pedidos entregados y cancelados."
            />

            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { etiqueta: 'Total de pedidos', valor: pedidos.length, estilo: 'bg-white text-slate-950' },
                { etiqueta: 'Entregados', valor: entregados, estilo: 'bg-emerald-50 text-emerald-800' },
                { etiqueta: 'Cancelados', valor: cancelados, estilo: 'bg-red-50 text-red-800' },
                { etiqueta: 'En progreso', valor: enProgreso.length, estilo: 'bg-amber-50 text-amber-800' },
              ].map((dato) => (
                <div key={dato.etiqueta} className={`rounded-2xl border border-slate-200 p-4 shadow-sm ${dato.estilo}`}>
                  <dt className="text-xs font-medium opacity-80">{dato.etiqueta}</dt>
                  <dd className="mt-1 text-2xl font-bold tabular-nums">{dato.valor}</dd>
                </div>
              ))}
            </dl>

            {cargando ? (
              <p className="text-sm text-slate-500">Cargando pedidos...</p>
            ) : sinSesion ? (
              avisoSinSesion
            ) : (
              <ListaPedidos
                pedidos={historial}
                nombreCliente={usuario.nombre}
                titulo="Pedidos finalizados"
                subtitulo="Del más reciente al más antiguo."
                mensajeVacio="Aún no tienes pedidos finalizados."
                detalleVacio="Cuando recibas o canceles un pedido aparecerá aquí."
              />
            )}

            {avisoError}
          </section>
        )}

        {vista === 'ubicacion' && (
          <section aria-labelledby="ubicacion-titulo" className="space-y-5">
            <EncabezadoVista
              antetitulo="Tu entrega"
              titulo={<span id="ubicacion-titulo">Ubicación de entrega</span>}
              detalle="Toca el mapa, usa tu ubicación o busca la dirección donde quieres recibir tu pedido."
            />

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-200/70 sm:p-7">
              <FormularioPedido
                direccion={direccion}
                setDireccion={setDireccion}
                ubicacion={ubicacion}
                setUbicacion={setUbicacion}
                textoBoton="Confirmar ubicación"
                alContinuar={() => {
                  if (!ubicacion || !direccion.trim() || direccion.startsWith('Buscando')) {
                    setError('Elige el punto de entrega en el mapa y espera a que se complete la dirección.')
                    return
                  }
                  setError('')
                  irA('inicio')
                  if (productosSeleccionados.length > 0) setCarritoAbierto(true)
                }}
              />
            </div>

            {avisoError}
          </section>
        )}
      </div>

      {/* Botón flotante del carrito (en todas las vistas) */}
      <button
        type="button"
        onClick={() => setCarritoAbierto(true)}
        aria-label={`Abrir carrito, ${cantidadEnCarrito} productos`}
        className="fixed bottom-5 right-5 z-[1400] flex items-center gap-2 rounded-full bg-blue-700 py-3 pl-4 pr-5 text-sm font-semibold text-white shadow-xl shadow-blue-900/30 transition hover:-translate-y-0.5 hover:bg-blue-800 focus:outline-none focus:ring-4 focus:ring-blue-600/30"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6" />
          <circle cx="9" cy="20" r="1.4" />
          <circle cx="17" cy="20" r="1.4" />
        </svg>
        Carrito
        {cantidadEnCarrito > 0 && (
          <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-white px-1.5 text-xs font-bold text-blue-800">
            {cantidadEnCarrito}
          </span>
        )}
        {totalCarritoCentavos > 0 && (
          <span className="tabular-nums text-blue-100">{formatoMoneda.format(totalCarritoCentavos / 100)}</span>
        )}
      </button>

      <CarritoLateral
        abierto={carritoAbierto}
        alCerrar={cerrarCarrito}
        productos={productosSeleccionados}
        subtotalCentavos={subtotalCarritoCentavos}
        envioCentavos={envioCentavos}
        totalCentavos={totalCarritoCentavos}
        alCambiarCantidad={cambiarCantidad}
        ubicacion={ubicacion}
        direccion={direccion}
        alElegirUbicacion={() => {
          setCarritoAbierto(false)
          irA('ubicacion')
        }}
        alPagar={abrirPago}
        error={carritoAbierto ? error : ''}
        errorCatalogo={catalogo.error}
      />

      {pagoAbierto && (
        <ModalPago
          productos={productosSeleccionados}
          subtotalCentavos={subtotalCarritoCentavos}
          envioCentavos={envioCentavos}
          totalCentavos={totalCarritoCentavos}
          direccion={direccion}
          enviando={enviando}
          error={errorPago}
          alCerrar={() => setPagoAbierto(false)}
          alConfirmar={pagarPedido}
        />
      )}
    </main>
  )

}

export default PortalCliente
