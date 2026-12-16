import { useCallback, useEffect, useRef, useState } from 'react'
import MapaRepartidor from './MapaRepartidor'
import { etiquetaEstado } from '../utils/estados'
import { formatoDuracion } from '../utils/tiempo'
import { useRepartidorSocket } from '../hooks/useRepartidorSocket';
import { mensajeAmigable } from '../utils/errores'
import { obtenerMisEntregas } from '../services/entregasService'
import { obtenerEnvios, obtenerTarifas } from '../services/pedidosService'
import { formatoMoneda } from '../utils/catalogo'
import { useNombres } from '../hooks/useNombres'
import { useEntregaEnRuta } from '../hooks/useEntregaEnRuta'
import { useNotificaciones } from '../context/notificaciones'

const ESTADO_DE_ENTREGA = { ASSIGNED: 'CONFIRMED', IN_TRANSIT: 'IN_TRANSIT', DELIVERED: 'DELIVERED' }
const aMs = (fecha) => (fecha ? new Date(fecha).getTime() : undefined)
const direccionCorta = (direccion) =>
  direccion?.split(',').slice(0, 2).map((parte) => parte.trim()).filter(Boolean).join(', ') || 'Sin dirección'

const ETIQUETA_ORIGEN = {
  gps: 'GPS del dispositivo',
  manual: 'fijada por ti en el mapa',
  defecto: 'aproximada',
}

const POSICION_POR_DEFECTO = { lat: -0.180653, lng: -78.467834 }
const LATIDO_MS = 10000

const ESTILOS_ESTADO = {
  CONFIRMED: 'bg-blue-50 text-blue-800 ring-blue-200',
  IN_TRANSIT: 'bg-violet-50 text-violet-800 ring-violet-200',
  DELIVERED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
}

const PASOS_ENTREGA = [
  { estado: 'CONFIRMED', texto: 'Aceptado' },
  { estado: 'IN_TRANSIT', texto: 'En camino' },
  { estado: 'DELIVERED', texto: 'Entregado' },
]

function Icono({ ruta, className = 'h-5 w-5' }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={ruta} />
    </svg>
  )
}

const RUTAS = {
  ofertas: 'M12 3a6 6 0 0 0-6 6c0 5-2 6-2 6h16s-2-1-2-6a6 6 0 0 0-6-6Zm-2 15a2 2 0 0 0 4 0',
  entrega: 'M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  check: 'm5 12 4.5 4.5L19 7',
  senal: 'M5 12.5a10 10 0 0 1 14 0M8 15.5a6 6 0 0 1 8 0M12 19h.01',
  pin: 'M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  dinero: 'M12 3v18M16.5 7.5C16 6 14.3 5 12 5 9.5 5 7.5 6.3 7.5 8.3c0 4.4 9 2.6 9 7 0 2-2 3.4-4.5 3.4-2.4 0-4.2-1.1-4.7-2.8',
}

function PanelRepartidor({ usuario, alCerrarSesion, onDisponibilidadChange }) {
  const { activo: chatDisponible, abrirChat } = useNotificaciones()
  const [posicion, setPosicion] = useState(null)
  const [disponible, setDisponible] = useState(true)
  const [ofertas, setOfertas] = useState([])
  const [entregas, setEntregas] = useState([])
  // Lo que gana el repartidor: envío de cada pedido y envío vigente (para las ofertas)
  const [envios, setEnvios] = useState({})
  const [tarifaEnvio, setTarifaEnvio] = useState(null)
  const [aviso, setAviso] = useState('')
  const [clientes, setClientes] = useState({})
  const nombres = useNombres(Object.values(clientes).concat(usuario.id), usuario.token)
  const nombreCliente = (pedidoId) => {
    const id = clientes[pedidoId]
    return id == null ? null : nombres[id] ?? `cliente #${id}`
  }
  // gps | manual | defecto: con 'defecto' la posición es solo aproximada y puede no ser la real
  const [origenUbicacion, setOrigenUbicacion] = useState('defecto')
  const [avisoUbicacion, setAvisoUbicacion] = useState('')
  const [error, setError] = useState('')
  const [ahora, setAhora] = useState(() => Date.now())

  const posicionRef = useRef(null)
  const disponibleRef = useRef(true)
  const ofertasRef = useRef([])


  const tienePosicion = posicion !== null

  useEffect(() => {
    posicionRef.current = posicion
    disponibleRef.current = disponible
    ofertasRef.current = ofertas
  }, [posicion, disponible, ofertas])

  useEffect(() => {
    onDisponibilidadChange?.(disponible)
  }, [disponible, onDisponibilidadChange])

  // Al iniciar sesión se toma la ubicación del dispositivo; si no hay permiso, se parte
  // del local y el repartidor puede mover su marcador en el mapa
  const localizar = useCallback(() => {
    const respaldo = (mensaje) => {
      setPosicion((actual) => actual ?? POSICION_POR_DEFECTO)
      setAvisoUbicacion(mensaje)
    }

    if (!navigator.geolocation) {
      setTimeout(
        () => respaldo('Tu navegador no ofrece ubicación: mueve el marcador en el mapa.'),
        0
      )
      return
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setPosicion({ lat: coords.latitude, lng: coords.longitude })
        setOrigenUbicacion('gps')
        setAvisoUbicacion('')
        setAviso('')
      },
      () =>
        respaldo(
          'No pudimos leer tu ubicación: arrastra el marcador o toca el mapa para indicar dónde estás.'
        ),
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }, [])

  useEffect(() => {
    localizar()
  }, [localizar])

  // Recupera las entregas del repartidor desde el servidor. Se usa al abrir el panel y cada
  // vez que se reconecta: así, tras recargar o perder la conexión, no se pierde el estado
  // de lo que ya tiene asignado.
  const sincronizarEntregas = useCallback(async () => {
    if (usuario.modoDemostracion || !usuario.token) return

    try {
      const lista = await obtenerMisEntregas(usuario.token)

      setEntregas(
        lista.map((entrega) => ({
          pedidoId: entrega.orderId,
          direccion: entrega.deliveryAddress,
          entregaLat: Number(entrega.deliveryLat),
          entregaLng: Number(entrega.deliveryLng),
          deliveryId: entrega.id,
          estado: ESTADO_DE_ENTREGA[entrega.status] ?? entrega.status,
          asignadoEn: aMs(entrega.assignedAt) ?? Date.now(),
          iniciadoEn: aMs(entrega.startedAt),
          entregadoEn: aMs(entrega.deliveredAt),
        }))
      )

      // Con una entrega en curso el repartidor está ocupado: no debe recibir más ofertas.
      if (lista.some((entrega) => entrega.status === 'ASSIGNED' || entrega.status === 'IN_TRANSIT')) {
        disponibleRef.current = false
        setDisponible(false)
      }
    } catch (err) {
      if (err.status === 401) alCerrarSesion?.(err.message)
    }
    // alCerrarSesion cambia en cada render del padre; no debe re-disparar la sincronización
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario.token, usuario.modoDemostracion])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    sincronizarEntregas()
  }, [sincronizarEntregas])

  useEffect(() => {
    if (usuario.modoDemostracion || !usuario.token) return undefined
    let cancelado = false
    obtenerTarifas(usuario.token)
      .then((tarifas) => {
        if (!cancelado) setTarifaEnvio(tarifas.costoEnvio)
      })
      .catch(() => {
        // Sin tarifas la oferta simplemente no muestra cuánto gana
      })
    return () => {
      cancelado = true
    }
  }, [usuario.token, usuario.modoDemostracion])

  // Envío de las entregas que aún no lo tienen (una consulta por grupo de pedidos nuevos)
  const idsSinEnvio = entregas
    .map((entrega) => entrega.pedidoId)
    .filter((id) => id != null && envios[id] === undefined)
    .join(',')
  useEffect(() => {
    if (!idsSinEnvio || usuario.modoDemostracion || !usuario.token) return undefined
    let cancelado = false
    const ids = idsSinEnvio.split(',')
    obtenerEnvios(ids, usuario.token)
      .then((nuevos) => {
        // Los que no vengan (pedido borrado) quedan en 0 para no volver a pedirlos
        if (!cancelado) setEnvios((anteriores) => ({ ...Object.fromEntries(ids.map((id) => [id, 0])), ...anteriores, ...nuevos }))
      })
      .catch(() => {})
    return () => {
      cancelado = true
    }
  }, [idsSinEnvio, usuario.token, usuario.modoDemostracion])

  // Cuenta regresiva de las ofertas
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(reloj)
  }, [])

  const quitarOferta = (id) =>
    setOfertas((anteriores) =>
      anteriores.filter((oferta) => oferta.offerId !== id && oferta.pedidoId !== id)
    )

  const alEvento = (tipo, datos = {}) => {
    const pedidoId = datos.orderId ?? datos.pedidoId

    if (tipo === 'DELIVERY_CONTEXT') {
      setClientes((anteriores) => ({
        ...anteriores,
        ...Object.fromEntries((Array.isArray(datos) ? datos : []).map((c) => [c.orderId, c.customerId])),
      }))
      return
    }
    if (datos.customerId != null && pedidoId != null) {
      setClientes((anteriores) => ({ ...anteriores, [pedidoId]: datos.customerId }))
    }

    if (tipo === 'OFFER_ORDER') {
      const recibidaEn = Date.now()
      const oferta = {
        ...datos,
        pedidoId,
        direccion: datos.deliveryAddress ?? datos.direccion ?? '',
        expiraEn: recibidaEn + Number(datos.expiresIn ?? 30000),
        recibidaEn,
      }

      setOfertas((anteriores) =>
        anteriores.some((actual) => actual.offerId === oferta.offerId)
          ? anteriores
          : [...anteriores, oferta]
      )
      setAviso('')
    } else if (tipo === 'CANCEL_OFFER' || tipo === 'OFFER_EXPIRED') {
      quitarOferta(datos.offerId ?? pedidoId)

      if (tipo === 'OFFER_EXPIRED') {
        setAviso('La oferta venció.')
      }
    } else if (tipo === 'ASSIGNMENT_CONFIRMED') {
      const oferta = ofertasRef.current.find(
        (actual) => actual.offerId === datos.offerId || actual.pedidoId === pedidoId
      )

      quitarOferta(datos.offerId ?? pedidoId)
      disponibleRef.current = false
      setDisponible(false)
      setEntregas((anteriores) => [
        ...anteriores.filter((entrega) => entrega.pedidoId !== pedidoId),
        {
          pedidoId,
          direccion: oferta?.direccion || datos.deliveryAddress || '',
          entregaLat: oferta?.deliveryLat ?? datos.deliveryLat,
          entregaLng: oferta?.deliveryLng ?? datos.deliveryLng,
          deliveryId: datos.deliveryId,
          estado: 'CONFIRMED',
          asignadoEn: datos.assignedAt ? new Date(datos.assignedAt).getTime() : Date.now(),
        },
      ])
      setAviso('La oferta fue asignada a ti.')
    } else if (tipo === 'ASSIGNMENT_FAILED') {
      quitarOferta(datos.offerId ?? pedidoId)
      setAviso(`No se pudo asignar la oferta: ${datos.reason || 'intenta nuevamente.'}`)
    } else if (tipo === 'DELIVERY_STATUS_UPDATED') {
      if (datos.status === 'CANCELLED') {
        setEntregas((anteriores) => anteriores.filter(
          (entrega) => entrega.deliveryId !== Number(datos.deliveryId) &&
            entrega.pedidoId !== Number(datos.orderId)
        ))
        disponibleRef.current = true
        setDisponible(true)
        setAviso('El pedido fue cancelado por el cliente.')
      } else {
        setEntregas((anteriores) => anteriores.map((entrega) =>
          entrega.deliveryId === Number(datos.deliveryId)
            ? {
                ...entrega,
                estado: datos.status,
                iniciadoEn: datos.startedAt ? new Date(datos.startedAt).getTime() : entrega.iniciadoEn,
                entregadoEn: datos.deliveredAt ? new Date(datos.deliveredAt).getTime() : entrega.entregadoEn,
              }
            : entrega
        ))
      }
    }
  }

  const conexion = useRepartidorSocket(usuario.token, {
    // Al reconectar se limpia el aviso de "conexión perdida"
    alConectar: () => {
      setError('')
      sincronizarEntregas()
    },
    alError: (mensaje) => {
      setError(mensajeAmigable(mensaje))
      setOfertas((anteriores) => anteriores.map((oferta) => ({ ...oferta, respondiendo: false })))
    },
    alEvento,
  })

  const { conectado, enviarUbicacion, actualizarEstadoEntrega } = conexion

  useEffect(() => {
    // Solo al conectarse o al tener posición por primera vez; los movimientos se envían en moverA
    if (!conectado || !posicionRef.current) return

    enviarUbicacion(posicionRef.current, disponibleRef.current)
  }, [conectado, tienePosicion, enviarUbicacion])

  useEffect(() => {
    if (!conectado) return

    const latido = setInterval(() => {
      const actual = posicionRef.current

      if (actual) {
        enviarUbicacion(actual, disponibleRef.current)
      }
    }, LATIDO_MS)

    return () => clearInterval(latido)
  }, [conectado, enviarUbicacion])

function moverA(punto) {
  setPosicion(punto)
  setOrigenUbicacion('manual')
  setAvisoUbicacion('')
  posicionRef.current = punto
  enviarUbicacion(punto, disponibleRef.current)
}

/*
function cambiarDisponibilidad() {
  const nuevo = !disponible
  setDisponible(nuevo)
  disponibleRef.current = nuevo
  enviarUbicacion(posicionRef.current, nuevo)
}
*/

function responder(oferta, aceptar) {
  setError('')
  const enviada = conexion.responderOferta(oferta, aceptar)

  if (!enviada) {
    setError('No se pudo enviar la respuesta. Revisa tu conexion e intentalo de nuevo.')
    return
  }

  if (aceptar) {
    setOfertas((anteriores) => anteriores.map((actual) =>
      actual.offerId === oferta.offerId ? { ...actual, respondiendo: true } : actual
    ))
  } else {
    quitarOferta(oferta.offerId)
  }
}

async function avanzar(entrega, nuevoEstado) {
  setError('')
  try {
    const actualizada = await actualizarEstadoEntrega(
      entrega.deliveryId,
      nuevoEstado
    )
    setEntregas((anteriores) =>
      anteriores.map((e) =>
        e.deliveryId === entrega.deliveryId
          ? {
              ...e,
              estado: actualizada.status,
              iniciadoEn: actualizada.startedAt
                ? new Date(actualizada.startedAt).getTime()
                : e.iniciadoEn,
              entregadoEn: actualizada.deliveredAt
                ? new Date(actualizada.deliveredAt).getTime()
                : e.entregadoEn,
            }
          : e
      )
    )
    if (nuevoEstado === 'DELIVERED') {
      // Entrega terminada: vuelve a recibir ofertas
      setDisponible(true)
      disponibleRef.current = true
      enviarUbicacion(posicionRef.current, true)
    }
    return true
  } catch (err) {
    setError(err.message || 'No se pudo actualizar el estado del pedido.')
    if (err.status === 401) alCerrarSesion(err.message)
    return false
  }
}

const activas = entregas.filter((e) => !['DELIVERED', 'CANCELLED'].includes(e.estado))
// Ruta y recorrido de la entrega en curso: "Iniciar entrega" pone la moto en marcha
const recorrido = useEntregaEnRuta({ posicion, entregas: activas, alMover: moverA, alAvanzar: avanzar })
const esHoy = (ms) => Boolean(ms) && new Date(ms).toDateString() === new Date(ahora).toDateString()
const entregadasHoy = entregas.filter((e) => e.estado === 'DELIVERED' && esHoy(e.entregadoEn))
const ganadoHoy = entregadasHoy.reduce((suma, e) => suma + (envios[e.pedidoId] ?? 0), 0)
// Primero las que están en curso (hay que atenderlas) y luego de la más reciente a la más antigua
const estaEnCurso = (e) => (['DELIVERED', 'CANCELLED'].includes(e.estado) ? 0 : 1)
const entregasOrdenadas = [...entregas].sort(
  (a, b) => estaEnCurso(b) - estaEnCurso(a) || (b.entregadoEn ?? b.asignadoEn ?? 0) - (a.entregadoEn ?? a.asignadoEn ?? 0)
)
const nombreCorto = usuario.nombre?.trim().split(/\s+/)[0] || 'repartidor'

const tarjeta = 'rounded-3xl border border-slate-200 bg-white shadow-sm shadow-slate-200/70'

return (
  <main className="min-h-screen bg-slate-50 text-slate-900">
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-8 sm:py-10">
      <section id="panel-repartidor" className="scroll-mt-28 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">J&amp;D Delivery</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Hola, {nombreCorto}.
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Recibes ofertas de los pedidos cercanos y gestionas tus entregas aquí.
          </p>
        </div>
        <p role="status" className="text-sm font-medium text-slate-500">
          {conectado ? 'En línea' : 'Sin conexión'}
        </p>
        {/*
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-blue-100 ring-1 ring-white/15 backdrop-blur-sm">
              <span className={`h-2 w-2 rounded-full ${conectado ? 'animate-pulse bg-emerald-400' : 'bg-red-400'}`} />
              {conectado ? 'En línea' : 'Sin conexión'} · Repartidor {nombres[usuario.id] ?? nombreCorto}
            </span>
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
              Hola, {nombreCorto}
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-50/75 sm:text-base">
              Recibes una oferta cuando eres uno de los 3 repartidores más cercanos al
              local. El primero en aceptar se queda con el pedido.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={disponible}
            onClick={cambiarDisponibilidad}
            className={`group flex items-center gap-4 rounded-2xl px-5 py-4 text-left ring-1 transition focus:outline-none focus:ring-4 focus:ring-blue-400/30 ${disponible
              ? 'bg-emerald-500/15 ring-emerald-400/40 hover:bg-emerald-500/20'
              : 'bg-white/5 ring-white/15 hover:bg-white/10'
              }`}
          >
            <span
              className={`relative h-8 w-14 shrink-0 rounded-full transition ${disponible ? 'bg-emerald-500' : 'bg-zinc-600'}`}
            >
              <span
                className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${disponible ? 'left-7' : 'left-1'}`}
              />
            </span>
            <span>
              <span className="block text-sm font-bold">
                {disponible ? 'Disponible para pedidos' : 'No disponible'}
              </span>
              <span className="block text-xs text-blue-100/70">
                {disponible
                  ? (origenUbicacion === 'defecto' && avisoUbicacion ? 'Con ubicación aproximada' : 'Estás recibiendo ofertas')
                  : 'Actívalo para recibir ofertas'}
              </span>
            </span>
          </button>
        </div>
        */}
      </section>

      <section aria-label="Resumen" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { etiqueta: 'Ganado hoy', valor: formatoMoneda.format(ganadoHoy), icono: RUTAS.dinero, color: 'text-emerald-600' },
          { etiqueta: 'Ofertas nuevas', valor: ofertas.length, icono: RUTAS.ofertas, color: 'text-amber-600' },
          { etiqueta: 'Entregas en curso', valor: activas.length, icono: RUTAS.entrega, color: 'text-blue-600' },
          { etiqueta: 'Entregadas hoy', valor: entregadasHoy.length, icono: RUTAS.check, color: 'text-emerald-600' },
        ].map((dato) => (
          <article key={dato.etiqueta} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60 p-4 sm:p-5">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 ${dato.color}`}>
              <Icono ruta={dato.icono} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">{dato.etiqueta}</p>
              <p className="truncate text-2xl font-bold tracking-tight text-slate-950">{dato.valor}</p>
            </div>
          </article>
        ))}
      </section>

      {error && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-5 text-red-700">
          {error}
        </p>
      )}
      {origenUbicacion === 'defecto' && avisoUbicacion && (
        <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-200 text-amber-900">
              <Icono ruta={RUTAS.pin} className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-bold text-amber-950">Estás usando una ubicación aproximada</p>
              <p className="mt-0.5 text-sm leading-5 text-amber-900">
                {avisoUbicacion} Las ofertas se reparten según tu cercanía al destino, así que si tu
                ubicación no es la real podrías recibir pedidos que no te corresponden o no recibir ninguno.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={localizar}
            className="shrink-0 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-amber-950 transition hover:bg-amber-400 focus:outline-none focus:ring-4 focus:ring-amber-400/40"
          >
            Reintentar ubicación
          </button>
        </div>
      )}
      {aviso && (
        <p role="status" className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm leading-5 text-blue-900">
          {aviso}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
        <section className={`${tarjeta} space-y-4 p-4 sm:p-6`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-950">Tu ubicación</h2>
              <p className="text-xs text-slate-500">Arrastra el marcador o toca el mapa para moverte.</p>
            </div>
            <button
              type="button"
              onClick={localizar}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-blue-600/15"
            >
              <Icono ruta={RUTAS.pin} className="h-4 w-4" />
              Usar mi ubicación
            </button>
          </div>
          {posicion ? (
            <MapaRepartidor posicion={posicion} alMover={moverA} ofertas={ofertas} entregas={activas} recorrido={recorrido} />
          ) : (
            <div className="flex h-80 items-center justify-center rounded-2xl border border-dashed border-slate-300 text-sm text-slate-500">
              Obteniendo tu ubicación…
            </div>
          )}
          {posicion && (
            <p className="text-xs text-slate-500">
              Posición enviada ({ETIQUETA_ORIGEN[origenUbicacion]}): {posicion.lat.toFixed(5)}, {posicion.lng.toFixed(5)} · se renueva cada 10 s y
              el servidor la usa para elegir a los más cercanos.
            </p>
          )}
        </section>

        <div className="space-y-6">
          <section className={`${tarjeta} p-5 sm:p-6`}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight text-slate-950">Ofertas nuevas</h2>
              {ofertas.length > 0 && (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                  {ofertas.length}
                </span>
              )}
            </div>

            {ofertas.length === 0 ? (
              <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-9 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                  <Icono ruta={RUTAS.ofertas} className="h-6 w-6" />
                </span>
                <p className="text-sm text-slate-500">
                  {disponible ? 'Esperando pedidos cercanos…' : 'Estás no disponible: no recibirás ofertas.'}
                </p>
              </div>
            ) : (
              <ul className="mt-4 space-y-3">
                {ofertas.map((oferta) => {
                  const total = Math.max(1, new Date(oferta.expiraEn).getTime() - (oferta.recibidaEn ?? ahora))
                  const restante = Math.max(0, new Date(oferta.expiraEn).getTime() - ahora)
                  const segundos = Math.ceil(restante / 1000)
                  const porcentaje = Math.min(100, (restante / total) * 100)
                  const urgente = segundos <= 10
                  return (
                    <li key={oferta.pedidoId} className="overflow-hidden rounded-2xl border border-amber-200 bg-amber-50">
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Nuevo pedido</p>
                          </div>
                          <span className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ring-1 ${urgente ? 'animate-pulse bg-red-100 text-red-700 ring-red-300' : 'bg-white text-amber-800 ring-amber-200'}`}>
                            {segundos} s
                          </span>
                        </div>
                        <p className="mt-2 text-sm leading-5 text-slate-800">{direccionCorta(oferta.direccion)}</p>
                        {tarifaEnvio > 0 && (
                          <p className="mt-1 text-sm font-bold text-emerald-700">Ganas {formatoMoneda.format(tarifaEnvio)} por esta entrega</p>
                        )}
                        {nombreCliente(oferta.pedidoId) && (
                          <p className="mt-1 text-sm font-medium text-slate-600">Cliente: {nombreCliente(oferta.pedidoId)}</p>
                        )}
                        {Number.isFinite(Number(oferta.deliveryLat)) && Number.isFinite(Number(oferta.deliveryLng)) && (
                          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500">
                            <Icono ruta={RUTAS.pin} className="h-3.5 w-3.5" />
                            Entrega: {Number(oferta.deliveryLat).toFixed(5)}, {Number(oferta.deliveryLng).toFixed(5)}
                          </p>
                        )}
                        <div className="mt-4 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={oferta.respondiendo}
                            onClick={() => responder(oferta, true)}
                            className="rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-950/30 transition hover:bg-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-400/30 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {oferta.respondiendo ? 'Esperando…' : 'Aceptar'}
                          </button>
                          <button
                            type="button"
                            disabled={oferta.respondiendo}
                            onClick={() => responder(oferta, false)}
                            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-300/40 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            Rechazar
                          </button>
                        </div>
                      </div>
                      <div className="h-1.5 bg-amber-100" aria-hidden="true">
                        <div className={`h-full transition-[width] duration-1000 ease-linear ${urgente ? 'bg-red-500' : 'bg-amber-400'}`} style={{ width: `${porcentaje}%` }} />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section id="entregas-repartidor" className={`${tarjeta} scroll-mt-28 p-5 sm:p-6`}>
            <h2 className="text-lg font-bold tracking-tight text-slate-950">Mis entregas</h2>

            {entregas.length === 0 ? (
              <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-9 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                  <Icono ruta={RUTAS.entrega} className="h-6 w-6" />
                </span>
                <p className="text-sm text-slate-500">Aquí aparecerán los pedidos que aceptes.</p>
              </div>
            ) : (
              <ul className="mt-4 space-y-3">
                {entregasOrdenadas.map((entrega) => {
                  const indice = PASOS_ENTREGA.findIndex((paso) => paso.estado === entrega.estado)
                  return (
                    <li key={entrega.pedidoId} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-lg font-bold text-slate-950">#{entrega.pedidoId}</p>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${ESTILOS_ESTADO[entrega.estado]}`}>
                          {etiquetaEstado(entrega.estado)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm leading-5 text-slate-700">{entrega.direccion}</p>
                      {envios[entrega.pedidoId] > 0 && (
                        <p className="mt-1 text-sm font-semibold text-emerald-700">
                          {entrega.estado === 'DELIVERED' ? 'Ganaste' : 'Ganas'} {formatoMoneda.format(envios[entrega.pedidoId])} por esta entrega
                        </p>
                      )}
                      {nombreCliente(entrega.pedidoId) && (
                        <p className="mt-1 text-sm font-medium text-slate-600">Entregar a: {nombreCliente(entrega.pedidoId)}</p>
                      )}
                      {chatDisponible && (
                        <button
                          type="button"
                          onClick={() => abrirChat(entrega.pedidoId)}
                          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4 5h16v11H8l-4 4z" />
                          </svg>
                          {entrega.estado === 'DELIVERED' ? 'Ver chat con el cliente' : 'Chatear con el cliente'}
                        </button>
                      )}

                      <ol className="mt-4 grid grid-cols-3 gap-2" aria-label="Etapas de la entrega">
                        {PASOS_ENTREGA.map((paso, i) => (
                          <li key={paso.estado} className="text-center">
                            <span className={`mx-auto block h-1.5 rounded-full ${i <= indice ? 'bg-blue-500' : 'bg-slate-200'}`} />
                            <span className={`mt-1.5 block text-[11px] font-semibold ${i <= indice ? 'text-blue-800' : 'text-slate-500'}`}>
                              {paso.texto}
                            </span>
                          </li>
                        ))}
                      </ol>

                      <p className="mt-3 text-xs font-semibold tabular-nums text-slate-500">
                        {entrega.estado === 'DELIVERED' ? 'Tiempo total' : 'Tiempo en curso'}:{' '}
                        <span className="text-slate-800">
                          {formatoDuracion((entrega.entregadoEn ?? ahora) - entrega.asignadoEn)}
                        </span>
                      </p>

                      {entrega.estado === 'CONFIRMED' && (
                        <button
                          type="button"
                          onClick={() => recorrido.iniciarEntrega(entrega)}
                          disabled={recorrido.enviando || (recorrido.esActiva(entrega) && !recorrido.ruta && !recorrido.enDestino)}
                          className="mt-3 w-full rounded-xl bg-violet-600 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-violet-500 focus:outline-none focus:ring-4 focus:ring-violet-400/30 disabled:cursor-wait disabled:opacity-60"
                        >
                          {recorrido.esActiva(entrega) && !recorrido.ruta && !recorrido.enDestino
                            ? 'Calculando la ruta…'
                            : 'Iniciar entrega'}
                        </button>
                      )}
                      {entrega.estado === 'IN_TRANSIT' && (
                        <>
                          {recorrido.esActiva(entrega) && !recorrido.enDestino && (
                            recorrido.simulando ? (
                              <p className="mt-3 rounded-xl bg-blue-50 px-3 py-2 text-center text-xs font-semibold text-blue-800">
                                🛵 En camino a la dirección de entrega…
                              </p>
                            ) : (
                              <button
                                type="button"
                                onClick={recorrido.continuarRecorrido}
                                disabled={!recorrido.ruta}
                                className="mt-3 w-full rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-blue-500 disabled:cursor-wait disabled:opacity-60"
                              >
                                {recorrido.ruta ? 'Continuar recorrido' : 'Calculando la ruta…'}
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() => recorrido.terminarEntrega(entrega)}
                            disabled={recorrido.enviando || (recorrido.esActiva(entrega) && !recorrido.enDestino)}
                            title={recorrido.enDestino ? undefined : 'Se habilita al llegar al punto de entrega'}
                            className="mt-3 w-full rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {recorrido.esActiva(entrega) && !recorrido.enDestino
                              ? 'Marcar como entregado (al llegar)'
                              : 'Marcar como entregado'}
                          </button>
                        </>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  </main>
)
}

export default PanelRepartidor
