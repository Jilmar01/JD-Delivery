import { useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { WS_URL } from '../services/pedidosService'
import {
  obtenerEstadisticas,
  obtenerHistogramaLogs,
  obtenerLogs,
  obtenerSalud,
} from '../services/monitoreoService'
import {
  BarraHttp,
  BarrasEnElTiempo,
  BarrasHorizontales,
  Cifra,
  Leyenda,
  Variacion,
} from '../components/GraficosMonitoreo'
import { COLORES_NIVEL, ETIQUETAS_NIVEL } from '../utils/coloresMonitoreo'

const RANGOS = [
  { minutos: 15, etiqueta: '15 min', anterior: 'los 15 min anteriores' },
  { minutos: 60, etiqueta: '1 hora', anterior: 'la hora anterior' },
  { minutos: 360, etiqueta: '6 horas', anterior: 'las 6 horas anteriores' },
  { minutos: 1440, etiqueta: '24 horas', anterior: null },
]
const numero = (valor) => new Intl.NumberFormat('es-EC').format(valor)
const ms = (valor) => `${new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 }).format(valor)} ms`
const horaMinuto = (t) => new Date(t).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })

/** Lo más importante de un gráfico, en una frase. */
function Conclusion({ children }) {
  return <p className="mb-4 mt-1 text-sm text-slate-700">{children}</p>
}

const NOMBRES_SERVICIO = {
  'auth-service': 'Autenticación',
  'order-service': 'Pedidos',
  'delivery-service': 'Entregas',
  'notification-service': 'Notificaciones',
  'socket-service': 'Despacho (TCP)',
  'websocket-service': 'Tiempo real',
}

const ESTILO_NIVEL = {
  error: 'bg-red-50 text-red-800 ring-red-200',
  warn: 'bg-amber-50 text-amber-900 ring-amber-200',
  info: 'bg-blue-50 text-blue-800 ring-blue-200',
  http: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  debug: 'bg-slate-100 text-slate-700 ring-slate-200',
}

const SERIES_NIVEL = ['info', 'warn', 'error'].map((clave) => ({
  clave,
  etiqueta: ETIQUETAS_NIVEL[clave],
  color: COLORES_NIVEL[clave],
}))
// Gráfico del visor: todos los niveles, cada uno siempre con su color (filtrar no repinta)
const SERIES_VISOR = ['http', 'info', 'warn', 'error'].map((clave) => ({
  clave,
  etiqueta: ETIQUETAS_NIVEL[clave],
  color: COLORES_NIVEL[clave],
}))
const SERIE_HTTP = [{ clave: 'http', etiqueta: 'Peticiones', color: COLORES_NIVEL.http }]

const MAX_LOGS = 300
const REFRESCO_MS = 15000

const nombreServicio = (s) => NOMBRES_SERVICIO[s] || s
const horaCompleta = (ms) =>
  new Date(ms).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function interpretarMensaje(mensaje) {
  try {
    const datos = JSON.parse(mensaje)
    if (datos && typeof datos === 'object' && !Array.isArray(datos)) {
      return {
        resumen: datos.event || datos.message || 'Log estructurado',
        detalle: JSON.stringify(datos, null, 2),
      }
    }
  } catch {
    // Los logs de formato anterior se muestran como texto.
  }
  return { resumen: mensaje.split('\n')[0], detalle: mensaje }
}

const coincide = (entrada, { servicio, nivel, texto }) =>
  (!servicio || entrada.service === servicio) &&
  (!nivel || entrada.level === nivel) &&
  (!texto || entrada.message.toLowerCase().includes(texto.toLowerCase()))

const tarjeta = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-200/60'

function PanelMonitoreo({ usuario, alCerrarSesion }) {
  const token = usuario.token
  const [minutos, setMinutos] = useState(60)
  const [salud, setSalud] = useState([])
  const [estadisticas, setEstadisticas] = useState(null)
  const [logs, setLogs] = useState([])
  const [servicio, setServicio] = useState('')
  const [nivel, setNivel] = useState('')
  const [texto, setTexto] = useState('')
  const [textoAplicado, setTextoAplicado] = useState('')
  const [pausado, setPausado] = useState(false)
  const [enVivo, setEnVivo] = useState(false)
  const [nuevosEnPausa, setNuevosEnPausa] = useState(0)
  const [expandido, setExpandido] = useState(null)
  const [trazaSeleccionada, setTrazaSeleccionada] = useState(null)
  const [logsTraza, setLogsTraza] = useState([])
  const [cargandoTraza, setCargandoTraza] = useState(false)
  const [errorTraza, setErrorTraza] = useState('')
  const [error, setError] = useState('')
  const [actualizado, setActualizado] = useState(null)
  const [histograma, setHistograma] = useState(null)

  const filtrosRef = useRef({})
  const pausadoRef = useRef(false)
  const solicitudTrazaRef = useRef(0)
  useEffect(() => {
    filtrosRef.current = { servicio, nivel, texto: textoAplicado }
    pausadoRef.current = pausado
  }, [servicio, nivel, textoAplicado, pausado])

  // Estado de servicios + estadísticas: al cambiar el rango y cada 15 s
  useEffect(() => {
    let cancelado = false
    const cargar = () =>
      Promise.all([obtenerSalud(token), obtenerEstadisticas(token, minutos)])
        .then(([nuevaSalud, nuevasEstadisticas]) => {
          if (cancelado) return
          setSalud(nuevaSalud)
          setEstadisticas(nuevasEstadisticas)
          setActualizado(Date.now())
          setError('')
        })
        .catch((err) => {
          if (!cancelado) {
            setError(err.message)
            if (err.status === 401) alCerrarSesion?.(err.message)
          }
        })

    cargar()
    const reloj = setInterval(cargar, REFRESCO_MS)
    return () => {
      cancelado = true
      clearInterval(reloj)
    }
  }, [alCerrarSesion, token, minutos])

  // La búsqueda de texto se aplica cuando dejas de escribir
  useEffect(() => {
    const espera = setTimeout(() => setTextoAplicado(texto.trim()), 350)
    return () => clearTimeout(espera)
  }, [texto])

  // Historial de logs según los filtros
  useEffect(() => {
    let cancelado = false
    obtenerLogs(token, { minutos, servicio, nivel, texto: textoAplicado })
      .then((datos) => {
        if (cancelado) return
        setLogs(datos)
        setNuevosEnPausa(0)
      })
      .catch((err) => {
        if (!cancelado) {
          setError(err.message)
          if (err.status === 401) alCerrarSesion?.(err.message)
        }
      })
    return () => {
      cancelado = true
    }
  }, [alCerrarSesion, token, minutos, servicio, nivel, textoAplicado])

  // Gráfico de los logs filtrados: al cambiar los filtros y cada 15 s (si no está en pausa)
  useEffect(() => {
    let cancelado = false
    const cargar = () =>
      obtenerHistogramaLogs(token, { minutos, servicio, nivel, texto: textoAplicado })
        .then((datos) => {
          if (!cancelado) setHistograma(datos)
        })
        .catch((err) => {
          if (!cancelado && err.status === 401) alCerrarSesion?.(err.message)
        })

    cargar()
    const reloj = setInterval(() => {
      if (!pausadoRef.current) cargar()
    }, REFRESCO_MS)
    return () => {
      cancelado = true
      clearInterval(reloj)
    }
  }, [alCerrarSesion, token, minutos, servicio, nivel, textoAplicado])

  async function abrirTraza(traceId) {
    const solicitud = ++solicitudTrazaRef.current
    setTrazaSeleccionada(traceId)
    setCargandoTraza(true)
    setErrorTraza('')
    setLogsTraza([])
    try {
      const entradas = await obtenerLogs(token, { minutos: 1440, texto: traceId, limite: 500 })
      if (solicitud === solicitudTrazaRef.current) {
        setLogsTraza(
          entradas
            .filter((entrada) => entrada.trace_id === traceId)
            .sort((a, b) => a.ts - b.ts)
        )
      }
    } catch (err) {
      if (solicitud === solicitudTrazaRef.current) {
        setErrorTraza(err.message)
        if (err.status === 401) alCerrarSesion?.(err.message)
      }
    } finally {
      if (solicitud === solicitudTrazaRef.current) setCargandoTraza(false)
    }
  }

  function cerrarTraza() {
    solicitudTrazaRef.current += 1
    setTrazaSeleccionada(null)
    setCargandoTraza(false)
  }

  useEffect(() => {
    if (!trazaSeleccionada) return undefined
    const alPresionarTecla = (evento) => {
      if (evento.key === 'Escape') {
        solicitudTrazaRef.current += 1
        setTrazaSeleccionada(null)
        setCargandoTraza(false)
      }
    }
    window.addEventListener('keydown', alPresionarTecla)
    return () => window.removeEventListener('keydown', alPresionarTecla)
  }, [trazaSeleccionada])

  // Logs nuevos en vivo
  useEffect(() => {
    const socket = io(WS_URL, { auth: { token }, transports: ['websocket', 'polling'] })
    socket.on('connect', () => setEnVivo(true))
    socket.on('disconnect', () => setEnVivo(false))
    socket.on('connect_error', () => setEnVivo(false))
    socket.on('LOG_ENTRIES', (entradas) => {
      const nuevas = entradas.filter((e) => coincide(e, filtrosRef.current)).reverse()
      if (nuevas.length === 0) return
      if (pausadoRef.current) {
        setNuevosEnPausa((n) => n + nuevas.length)
        return
      }
      setLogs((anteriores) => [...nuevas, ...anteriores].slice(0, MAX_LOGS))
    })
    return () => {
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [token])

  function reanudar() {
    setPausado(false)
    setNuevosEnPausa(0)
    obtenerLogs(token, { minutos, servicio, nivel, texto: textoAplicado })
      .then(setLogs)
      .catch((err) => {
        setError(err.message)
        if (err.status === 401) alCerrarSesion?.(err.message)
      })
  }

  const servicios = estadisticas?.servicios ?? []
  const datosServicio = Object.fromEntries(servicios.map((s) => [s.service, s]))
  const caidos = salud.filter((s) => !s.up).length
  const rangoSeleccionado = RANGOS.find((r) => r.minutos === minutos)
  const rangoActual = rangoSeleccionado?.etiqueta
  const contra = rangoSeleccionado?.anterior

  // Cifras clave de los gráficos
  const anterior = estadisticas?.anterior ?? null
  const buckets = estadisticas?.buckets ?? []
  const picoHttp = buckets.reduce((m, b) => (b.http > (m?.http ?? 0) ? b : m), null)
  const peticiones = servicios.reduce((s, x) => s + x.requests, 0)
  const msMedio = peticiones
    ? Math.round((servicios.reduce((s, x) => s + (x.avgMs ?? 0) * x.requests, 0) / peticiones) * 10) / 10
    : null
  const totalErrores = estadisticas?.totales.error ?? 0
  const masErrores = [...servicios].sort((a, b) => b.error - a.error)[0]
  const http = estadisticas?.http ?? {}
  const totalRespuestas = ['2xx', '3xx', '4xx', '5xx'].reduce((s, c) => s + (http[c] || 0), 0)
  const correctas = totalRespuestas
    ? Math.round((((http['2xx'] || 0) + (http['3xx'] || 0)) / totalRespuestas) * 1000) / 10
    : null

  // Filtros: la lista de servicios manda (siempre completa, con su total de logs);
  // la de niveles muestra solo los niveles que tiene el servicio elegido.
  const NIVELES_FILTRO = ['error', 'warn', 'info', 'http']
  const cantidad = (s, n) => {
    if (!estadisticas) return null
    const lista = s ? servicios.filter((x) => x.service === s) : servicios
    return lista.reduce(
      (suma, x) => suma + (n ? x.niveles?.[n] ?? 0 : NIVELES_FILTRO.reduce((t, k) => t + (x.niveles?.[k] ?? 0), 0)),
      0
    )
  }
  const conteoServicio = (s) => cantidad(s, '')
  const conteoNivel = (n) => cantidad(servicio, n)
  const opcionesServicio = Object.keys(NOMBRES_SERVICIO)
  const opcionesNivel = estadisticas
    ? NIVELES_FILTRO.filter((n) => n === nivel || conteoNivel(n) > 0)
    : NIVELES_FILTRO

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-5 py-8 text-slate-900 sm:px-8 sm:py-10">
      <section className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Operaciones · Monitoreo</p>
          <h2 className="mt-2 text-2xl font-bold text-slate-950 sm:text-3xl">Salud del sistema y logs</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
            Estado de cada microservicio y los logs de todos ellos en un solo lugar.
            {actualizado && ` Actualizado a las ${horaCompleta(actualizado)}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Periodo">
          {RANGOS.map((r) => (
            <button
              key={r.minutos}
              type="button"
              onClick={() => setMinutos(r.minutos)}
              aria-pressed={minutos === r.minutos}
              className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                minutos === r.minutos
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'
              }`}
            >
              {r.etiqueta}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>
      )}

      {/* Estado de los servicios */}
      <section aria-labelledby="titulo-servicios">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h3 id="titulo-servicios" className="text-lg font-bold text-slate-950">Servicios</h3>
          {salud.length > 0 && (
            <p className={`text-sm font-medium ${caidos ? 'text-red-700' : 'text-emerald-700'}`}>
              {caidos ? `⚠ ${caidos} servicio(s) sin responder` : '✓ Todos los servicios responden'}
            </p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(salud.length ? salud : Object.keys(NOMBRES_SERVICIO).map((s) => ({ service: s, cargando: true }))).map((s) => {
            const datos = datosServicio[s.service]
            return (
              <article key={s.service} className={tarjeta}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-950">{nombreServicio(s.service)}</p>
                    <p className="text-xs text-slate-500">{s.service}</p>
                  </div>
                  {s.cargando ? (
                    <span className="text-xs text-slate-400">Consultando…</span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                        s.up ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-red-50 text-red-800 ring-red-200'
                      }`}
                    >
                      <span aria-hidden="true">{s.up ? '●' : '✕'}</span>
                      {s.up ? 'En línea' : 'Caído'}
                    </span>
                  )}
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  {s.service === 'socket-service' ? (
                    // El despacho habla TCP, no HTTP: se mide por pedidos y ofertas que maneja
                    <>
                      <div>
                        <dt className="text-slate-500">Pedidos recibidos</dt>
                        <dd className="mt-0.5 text-base font-bold tabular-nums">{datos?.eventos?.pedidosDespacho ?? '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Ofertas aceptadas</dt>
                        <dd className="mt-0.5 text-base font-bold tabular-nums">{datos?.eventos?.ofertasAceptadas ?? '—'}</dd>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <dt className="text-slate-500">Peticiones</dt>
                        <dd className="mt-0.5 text-base font-bold tabular-nums">{datos?.requests ?? '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Resp. media</dt>
                        <dd className="mt-0.5 text-base font-bold tabular-nums">{datos?.avgMs != null ? `${datos.avgMs} ms` : '—'}</dd>
                      </div>
                    </>
                  )}
                  <div>
                    <dt className="text-slate-500">Errores</dt>
                    <dd className={`mt-0.5 text-base font-bold tabular-nums ${datos?.error ? 'text-red-700' : ''}`}>
                      {datos?.error ?? '—'}
                    </dd>
                  </div>
                </dl>
                {!s.cargando && (s.detail || datos?.ultimoError) && (
                  <p className="mt-3 truncate border-t border-slate-100 pt-3 text-xs text-slate-500" title={datos?.ultimoError?.message || s.detail}>
                    {s.up && datos?.ultimoError
                      ? `Último error ${horaCompleta(datos.ultimoError.ts)}: ${datos.ultimoError.message}`
                      : s.detail}
                  </p>
                )}
              </article>
            )
          })}
        </div>
      </section>

      {/* Gráficos */}
      {estadisticas && (
        <section className="grid gap-4 lg:grid-cols-2" aria-label="Gráficos">
          <article className={tarjeta}>
            <h3 className="font-bold text-slate-950">Peticiones HTTP</h3>
            <Conclusion>
              {picoHttp ? (
                <>
                  Momento de más carga: <strong>{horaMinuto(picoHttp.t)}</strong> con{' '}
                  <strong>{numero(picoHttp.http)} peticiones</strong> en {estadisticas.intervaloMin} min.
                </>
              ) : (
                `Sin peticiones en las últimas ${rangoActual}.`
              )}
            </Conclusion>
            <div className="mb-4 grid grid-cols-3 gap-3">
              <Cifra etiqueta="Total" valor={numero(estadisticas.totales.http)}>
                {contra && <Variacion actual={estadisticas.totales.http} anterior={anterior?.http} contra={contra} />}
              </Cifra>
              <Cifra
                etiqueta={`Promedio por ${estadisticas.intervaloMin === 1 ? 'minuto' : `${estadisticas.intervaloMin} min`}`}
                valor={numero(Math.round(estadisticas.totales.http / Math.max(1, buckets.length)))}
              />
              <Cifra etiqueta="Respuesta media" valor={msMedio == null ? '—' : ms(msMedio)}>
                {contra && msMedio != null && anterior?.avgMs != null && (
                  <Variacion actual={msMedio} anterior={anterior.avgMs} formato={ms} mejorSiBaja contra={contra} />
                )}
              </Cifra>
            </div>
            <BarrasEnElTiempo titulo="Peticiones HTTP" buckets={buckets} series={SERIE_HTTP} intervaloMin={estadisticas.intervaloMin} />
          </article>

          <article className={tarjeta}>
            <h3 className="font-bold text-slate-950">Logs por nivel</h3>
            <Conclusion>
              {totalErrores === 0 && estadisticas.totales.warn === 0 ? (
                <>✓ Sin errores ni avisos en las últimas {rangoActual}.</>
              ) : (
                <>
                  <strong>{numero(totalErrores)} {totalErrores === 1 ? 'error' : 'errores'}</strong> y{' '}
                  <strong>{numero(estadisticas.totales.warn)} {estadisticas.totales.warn === 1 ? 'aviso' : 'avisos'}</strong> en las
                  últimas {rangoActual}. Revísalos filtrando el visor de logs por nivel.
                </>
              )}
            </Conclusion>
            <div className="mb-4 grid grid-cols-3 gap-3">
              <Cifra etiqueta="Errores" valor={numero(totalErrores)}>
                {contra && <Variacion actual={totalErrores} anterior={anterior?.error} mejorSiBaja contra={contra} />}
              </Cifra>
              <Cifra etiqueta="Avisos" valor={numero(estadisticas.totales.warn)}>
                {contra && <Variacion actual={estadisticas.totales.warn} anterior={anterior?.warn} mejorSiBaja contra={contra} />}
              </Cifra>
              <Cifra etiqueta="Info" valor={numero(estadisticas.totales.info)} />
            </div>
            <div className="mb-3">
              <Leyenda series={SERIES_NIVEL} totales={estadisticas.totales} />
            </div>
            <BarrasEnElTiempo titulo="Logs por nivel" buckets={buckets} series={SERIES_NIVEL} intervaloMin={estadisticas.intervaloMin} />
          </article>

          <article className={tarjeta}>
            <h3 className="font-bold text-slate-950">Errores por servicio</h3>
            <Conclusion>
              {totalErrores === 0 ? (
                <>✓ Ningún servicio registró errores en las últimas {rangoActual}.</>
              ) : (
                <>
                  <strong>{nombreServicio(masErrores.service)}</strong> concentra{' '}
                  <strong>{numero(masErrores.error)}</strong> de {numero(totalErrores)} errores (
                  {Math.round((masErrores.error / totalErrores) * 100)} %).
                </>
              )}
            </Conclusion>
            <BarrasHorizontales
              color={COLORES_NIVEL.error}
              datos={[...servicios]
                .sort((a, b) => b.error - a.error)
                .map((s) => ({
                  clave: s.service,
                  etiqueta: nombreServicio(s.service),
                  detalle: s.warn ? `${numero(s.warn)} avisos` : undefined,
                  valor: s.error,
                }))}
            />
          </article>

          <article className={tarjeta}>
            <h3 className="font-bold text-slate-950">Respuestas HTTP</h3>
            <Conclusion>
              {correctas == null ? (
                `Sin peticiones en las últimas ${rangoActual}.`
              ) : (
                <>
                  <strong>{String(correctas).replace('.', ',')} %</strong> de las peticiones respondieron bien (2xx o 3xx).
                  {http['5xx'] > 0 && (
                    <> Hubo <strong>{numero(http['5xx'])}</strong> fallas del servidor (5xx).</>
                  )}
                </>
              )}
            </Conclusion>
            <BarraHttp http={estadisticas.http} />
          </article>
        </section>
      )}

      {/* Visor de logs */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/60" aria-labelledby="titulo-logs">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:px-7">
          <div>
            <h3 id="titulo-logs" className="flex items-center gap-2 text-lg font-bold text-slate-950">
              Logs
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${
                  enVivo && !pausado ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                }`}
              >
                <span aria-hidden="true">{enVivo && !pausado ? '●' : '❚❚'}</span>
                {pausado ? 'En pausa' : enVivo ? 'En vivo' : 'Sin conexión en vivo'}
              </span>
            </h3>
            <p className="mt-1 text-sm text-slate-500">Haz clic en una fila para ampliar el mensaje o en un trace ID para ver la operación completa.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar por servicio"
              value={servicio}
              onChange={(e) => {
                const nuevo = e.target.value
                setServicio(nuevo)
                // Si el servicio elegido no tiene logs del nivel actual, se vuelve a "Todos los niveles"
                if (nivel && cantidad(nuevo, nivel) === 0) setNivel('')
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">
                Todos los servicios{conteoServicio('') !== null ? ` (${conteoServicio('')})` : ''}
              </option>
              {opcionesServicio.map((s) => (
                <option key={s} value={s}>
                  {nombreServicio(s)}{conteoServicio(s) !== null ? ` (${conteoServicio(s)})` : ''}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar por nivel"
              value={nivel}
              onChange={(e) => setNivel(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">
                Todos los niveles{conteoNivel('') !== null ? ` (${conteoNivel('')})` : ''}
              </option>
              {opcionesNivel.map((n) => (
                <option key={n} value={n}>
                  {ETIQUETAS_NIVEL[n]}{conteoNivel(n) !== null ? ` (${conteoNivel(n)})` : ''}
                </option>
              ))}
            </select>
            <input
              type="search"
              aria-label="Buscar en los logs"
              placeholder="Buscar… (ej. pedido 23)"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="w-48 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => (pausado ? reanudar() : setPausado(true))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50"
            >
              {pausado ? `Reanudar${nuevosEnPausa ? ` (${nuevosEnPausa} nuevos)` : ''}` : 'Pausar'}
            </button>
          </div>
        </div>

        {/* Gráfico de lo que muestra el visor (sigue los filtros) */}
        {histograma && (() => {
          const seriesVisibles = SERIES_VISOR.filter(
            (s) => s.clave === nivel || histograma.buckets.some((b) => b[s.clave] > 0)
          )
          const pico = histograma.buckets.reduce(
            (m, b) => {
              const total = seriesVisibles.reduce((t, s) => t + b[s.clave], 0)
              return total > m.total ? { t: b.t, total } : m
            },
            { t: null, total: 0 }
          )
          const filtrosTexto = [
            servicio ? nombreServicio(servicio) : 'Todos los servicios',
            nivel ? ETIQUETAS_NIVEL[nivel] : 'todos los niveles',
            textoAplicado && `“${textoAplicado}”`,
          ].filter(Boolean).join(' · ')

          return (
            <div className="border-b border-slate-200 px-5 py-5 sm:px-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-950">Logs filtrados en el tiempo</p>
                  <p className="text-xs text-slate-500">{filtrosTexto} · últimas {rangoActual}</p>
                </div>
                <div className="flex flex-wrap gap-6">
                  <Cifra etiqueta="Logs que coinciden" valor={numero(histograma.total)}>
                    {contra && <Variacion actual={histograma.total} anterior={histograma.anterior} contra={contra} />}
                  </Cifra>
                  <Cifra
                    etiqueta="Momento con más logs"
                    valor={pico.t == null ? '—' : horaMinuto(pico.t)}
                    detalle={pico.t == null ? undefined : `${numero(pico.total)} en ${histograma.intervaloMin} min`}
                  />
                  {histograma.avgMs != null && <Cifra etiqueta="Respuesta media" valor={ms(histograma.avgMs)} />}
                </div>
              </div>
              {histograma.total === 0 ? (
                <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
                  Ningún log coincide con estos filtros en las últimas {rangoActual}.
                </p>
              ) : (
                <div className="mt-4">
                  {seriesVisibles.length > 1 && (
                    <div className="mb-2">
                      <Leyenda
                        series={seriesVisibles}
                        totales={Object.fromEntries(
                          seriesVisibles.map((s) => [s.clave, histograma.buckets.reduce((t, b) => t + b[s.clave], 0)])
                        )}
                      />
                    </div>
                  )}
                  <BarrasEnElTiempo
                    titulo="Logs filtrados"
                    buckets={histograma.buckets}
                    series={seriesVisibles}
                    intervaloMin={histograma.intervaloMin}
                    alto={170}
                  />
                </div>
              )}
            </div>
          )
        })()}

        <div className="max-h-[32rem] overflow-auto">
          <table className="w-full min-w-[940px] text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-3 sm:px-7">Hora</th>
                <th scope="col" className="px-3 py-3">Servicio</th>
                <th scope="col" className="px-3 py-3">Nivel</th>
                <th scope="col" className="px-3 py-3">Trace ID</th>
                <th scope="col" className="px-3 py-3">Mensaje</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan="5" className="px-5 py-12 text-center text-slate-500">
                    No hay logs para estos filtros en las últimas {rangoActual}.
                  </td>
                </tr>
              ) : (
                logs.map((e) => {
                  const abierto = expandido === e.id
                  const mensaje = interpretarMensaje(e.message)
                  return (
                    <tr
                      key={e.id}
                      onClick={() => setExpandido(abierto ? null : e.id)}
                      className={`cursor-pointer align-top hover:bg-slate-50 ${e.level === 'error' ? 'bg-red-50/40' : ''}`}
                    >
                      <td className="whitespace-nowrap px-5 py-2.5 font-mono text-xs tabular-nums text-slate-500 sm:px-7">
                        {horaCompleta(e.ts)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-700">{nombreServicio(e.service)}</td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${ESTILO_NIVEL[e.level] || ESTILO_NIVEL.debug}`}>
                          {ETIQUETAS_NIVEL[e.level] || e.level}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs">
                        {e.trace_id ? (
                          <button
                            type="button"
                            title={e.trace_id}
                            aria-label={`Ver operación ${e.trace_id}`}
                            onClick={(evento) => {
                              evento.stopPropagation()
                              void abrirTraza(e.trace_id)
                            }}
                            className="rounded px-1 py-0.5 text-blue-700 underline decoration-blue-300 underline-offset-2 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            {e.trace_id.slice(0, 8)}…
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-800">
                        {abierto ? (
                          <pre className="whitespace-pre-wrap break-words">{mensaje.detalle}</pre>
                        ) : (
                          <span className="line-clamp-1 break-all">{mensaje.resumen}</span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500 sm:px-7">
          Mostrando {logs.length} entradas (máximo {MAX_LOGS}). Los logs vienen de la carpeta <code>logs/</code> de cada servicio.
        </p>
      </section>

      {trazaSeleccionada && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) cerrarTraza()
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-operacion-traza"
            className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 p-5 sm:p-6">
              <div className="min-w-0">
                <h3 id="titulo-operacion-traza" className="text-lg font-bold text-slate-950">
                  Operación completa
                </h3>
                <p className="mt-1 break-all font-mono text-xs text-slate-500">{trazaSeleccionada}</p>
              </div>
              <button
                type="button"
                onClick={cerrarTraza}
                aria-label="Cerrar operación"
                className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
            </header>
            <div className="overflow-y-auto p-5 sm:p-6">
              {cargandoTraza ? (
                <p className="text-sm text-slate-500">Cargando eventos de la operación…</p>
              ) : errorTraza ? (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {errorTraza}
                </p>
              ) : logsTraza.length === 0 ? (
                <p className="text-sm text-slate-500">No se encontraron eventos para este trace ID en las últimas 24 horas.</p>
              ) : (
                <ol className="space-y-4">
                  {logsTraza.map((entrada) => {
                    const mensaje = interpretarMensaje(entrada.message)
                    return (
                      <li key={entrada.id} className="rounded-xl border border-slate-200 p-4">
                        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <time className="font-mono text-xs text-slate-500">
                            {new Date(entrada.ts).toLocaleString('es-EC')}
                          </time>
                          <span className="text-xs font-semibold text-slate-700">{nombreServicio(entrada.service)}</span>
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${ESTILO_NIVEL[entrada.level] || ESTILO_NIVEL.debug}`}>
                            {ETIQUETAS_NIVEL[entrada.level] || entrada.level}
                          </span>
                        </div>
                        <p className="mb-2 text-sm font-semibold text-slate-900">{mensaje.resumen}</p>
                        <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-700">
                          {mensaje.detalle}
                        </pre>
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

export default PanelMonitoreo
