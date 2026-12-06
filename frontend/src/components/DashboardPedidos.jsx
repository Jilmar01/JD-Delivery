import { useEffect, useState } from 'react'
import { BarrasEnElTiempo, BarrasHorizontales, Cifra, Leyenda, Variacion } from './GraficosMonitoreo'
import { obtenerTodasLasEntregas } from '../services/entregasService'
import { useNombres } from '../hooks/useNombres'
import { productosDeNotas } from '../utils/catalogo'

// Dashboard del administrador: cuánto se vendió, si sube o baja frente al periodo anterior
// y lo más importante de cada gráfico escrito en texto.
// Colores (validados para daltonismo y contraste): entregados verde, en curso azul, cancelados rojo.
const SERIES_PEDIDOS = [
  { clave: 'entregados', etiqueta: 'Entregados', color: '#0aac23' },
  { clave: 'enCurso', etiqueta: 'En curso', color: '#257de0' },
  { clave: 'cancelados', etiqueta: 'Cancelados', color: '#dc3c3d' },
]
// Cada venta se reparte en tres partes (validadas para daltonismo; el naranja lleva leyenda con valores)
const SERIES_REPARTO = [
  { clave: 'restaurantes', etiqueta: 'Para restaurantes', color: '#f18a59' },
  { clave: 'envios', etiqueta: 'Envíos (repartidores)', color: '#257de0' },
  { clave: 'ganancia', etiqueta: 'Ganancia J&D', color: '#0aac23' },
]
const SERIE_HORAS = [{ clave: 'pedidos', etiqueta: 'Pedidos', color: '#257de0' }]

const RANGOS = [
  { dias: 7, etiqueta: '7 días' },
  { dias: 30, etiqueta: '30 días' },
  { dias: 90, etiqueta: '90 días' },
]
const DIA_MS = 24 * 60 * 60 * 1000

const dinero = (valor) =>
  new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: valor >= 1000 ? 0 : 2 }).format(valor)
const entero = (valor) => new Intl.NumberFormat('es-EC').format(valor)
const decimal = (valor) => new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 }).format(valor)
const diaCorto = (ms) => new Date(ms).toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit' })
const diaLargo = (ms) => new Date(ms).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })
const inicioDelDia = (ms) => {
  const fecha = new Date(ms)
  fecha.setHours(0, 0, 0, 0)
  return fecha.getTime()
}
const duracion = (minutos) => {
  if (minutos == null) return '—'
  if (minutos < 60) return `${Math.round(minutos)} min`
  return `${Math.floor(minutos / 60)} h ${Math.round(minutos % 60)} min`
}
const plural = (n, uno, varios) => `${entero(n)} ${n === 1 ? uno : varios}`

// Productos del pedido con su importe. El portal del cliente los guarda en las notas
// ("Pizza x2, Papas x1"); si el pedido trae items (API), se usan esos.
function productosDelPedido(pedido) {
  if (pedido.items?.length) {
    return pedido.items.map((i) => ({
      nombre: i.productName,
      cantidad: Number(i.quantity) || 0,
      importe: Number(i.subtotal) || (Number(i.unitPrice) || 0) * (Number(i.quantity) || 0),
    }))
  }
  return productosDeNotas(pedido.notes).map(({ comida, cantidad }) => ({
    nombre: comida.nombre,
    cantidad,
    importe: comida.precioDemo * cantidad,
  }))
}

// Reparto del dinero de un pedido: total = restaurantes + envío + ganancia de J&D
function dineroDe(pedido) {
  const total = Number(pedido.total) || 0
  const envio = Number(pedido.deliveryFee) || 0
  const ganancia = Number(pedido.commission) || 0
  return { total, envio, ganancia, restaurantes: Math.max(0, total - envio - ganancia) }
}

// Cifras de dinero y de pedidos de una lista de pedidos
function resumir(lista) {
  const r = {
    pedidos: lista.length, entregados: 0, cancelados: 0, enCurso: 0,
    ventas: 0, ganancia: 0, envios: 0, restaurantes: 0, porCobrar: 0, perdido: 0,
  }
  for (const p of lista) {
    const { total, envio, ganancia, restaurantes } = dineroDe(p)
    if (p.estado === 'ENTREGADO') {
      r.entregados += 1
      r.ventas += total
      r.ganancia += ganancia
      r.envios += envio
      r.restaurantes += restaurantes
    } else if (p.estado === 'CANCELADO') {
      r.cancelados += 1
      r.perdido += total
    } else {
      r.enCurso += 1
      r.porCobrar += total
    }
  }
  const finalizados = r.entregados + r.cancelados
  r.ticket = r.entregados ? r.ventas / r.entregados : null
  r.gananciaPorPedido = r.entregados ? r.ganancia / r.entregados : null
  r.tasaEntrega = finalizados ? Math.round((r.entregados / finalizados) * 100) : null
  return r
}

const tarjeta = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-200/60'

function Indicador({ etiqueta, valor, detalle, children }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-500">{etiqueta}</p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-950">{valor}</p>
      {detalle && <p className="mt-1 text-xs text-slate-500">{detalle}</p>}
      {children}
    </article>
  )
}

/** Lo más importante de un gráfico, en una frase. */
function Conclusion({ children }) {
  return <p className="mb-4 mt-1 text-sm text-slate-700">{children}</p>
}

function DashboardPedidos({ pedidos, token }) {
  const [dias, setDias] = useState(30)
  const [entregas, setEntregas] = useState([])
  const [hoy] = useState(() => inicioDelDia(Date.now()))

  // Entregas (repartidor y tiempos): se vuelven a pedir cuando cambia algún pedido.
  const firma = pedidos.map((p) => `${p.id}:${p.estado}`).join(',')
  useEffect(() => {
    if (!token) return undefined
    let cancelado = false
    const espera = setTimeout(() => {
      obtenerTodasLasEntregas(token)
        .then((datos) => {
          if (!cancelado) setEntregas(datos)
        })
        .catch(() => {
          // Sin entregas el dashboard sigue mostrando los datos de pedidos.
        })
    }, 500)
    return () => {
      cancelado = true
      clearTimeout(espera)
    }
  }, [token, firma])

  const desde = hoy - (dias - 1) * DIA_MS
  const desdeAnterior = desde - dias * DIA_MS
  const creadoEn = (p) => new Date(p.createdAt).getTime()
  const delPeriodo = pedidos.filter((p) => creadoEn(p) >= desde)
  const delAnterior = pedidos.filter((p) => creadoEn(p) >= desdeAnterior && creadoEn(p) < desde)
  const actual = resumir(delPeriodo)
  const anterior = resumir(delAnterior)
  const contra = `los ${dias} días anteriores`

  // Pedidos y ventas por día, pedidos por hora, ventas por producto
  const porDia = Array.from({ length: dias }, (_, i) => ({
    t: desde + i * DIA_MS,
    entregados: 0,
    enCurso: 0,
    cancelados: 0,
    ventas: 0,
    restaurantes: 0,
    envios: 0,
    ganancia: 0,
  }))
  const porHora = Array.from({ length: 24 }, (_, h) => ({ t: h, pedidos: 0 }))
  const productos = new Map()

  for (const p of delPeriodo) {
    const creado = new Date(p.createdAt)
    const dia = porDia[Math.floor((inicioDelDia(creado.getTime()) - desde) / DIA_MS)]
    porHora[creado.getHours()].pedidos += 1

    if (p.estado === 'ENTREGADO') {
      if (dia) {
        const dinero = dineroDe(p)
        dia.entregados += 1
        dia.ventas += dinero.total
        dia.restaurantes += dinero.restaurantes
        dia.envios += dinero.envio
        dia.ganancia += dinero.ganancia
      }
      for (const { nombre, cantidad, importe } of productosDelPedido(p)) {
        const prod = productos.get(nombre) || { unidades: 0, ventas: 0 }
        prod.unidades += cantidad
        prod.ventas += importe
        productos.set(nombre, prod)
      }
    } else if (p.estado === 'CANCELADO') {
      if (dia) dia.cancelados += 1
    } else if (dia) {
      dia.enCurso += 1
    }
  }
  const redondear = (v) => Math.round(v * 100) / 100
  for (const d of porDia) {
    d.ventas = redondear(d.ventas)
    d.restaurantes = redondear(d.restaurantes)
    d.envios = redondear(d.envios)
    d.ganancia = redondear(d.ganancia)
  }

  const pedidosDelDia = (d) => d.entregados + d.enCurso + d.cancelados
  const mejorDiaPedidos = porDia.reduce((m, d) => (pedidosDelDia(d) > pedidosDelDia(m) ? d : m), porDia[0])
  const mejorDiaVentas = porDia.reduce((m, d) => (d.ventas > m.ventas ? d : m), porDia[0])
  const diasConVentas = porDia.filter((d) => d.ventas > 0).length
  const horaPico = porHora.reduce((m, h) => (h.pedidos > m.pedidos ? h : m), porHora[0])

  const ventasProductos = [...productos.values()].reduce((s, p) => s + p.ventas, 0)
  const topProductos = [...productos.entries()].sort((a, b) => b[1].ventas - a[1].ventas).slice(0, 6)
  const porcentaje = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : 0)

  // Entregas completadas: tiempo y repartidor (periodo actual y anterior)
  const completadasDe = (lista) => {
    const ids = new Set(lista.map((p) => Number(p.id)))
    return entregas.filter((e) => e.status === 'DELIVERED' && e.assignedAt && e.deliveredAt && ids.has(Number(e.orderId)))
  }
  const minutosDe = (e) => (new Date(e.deliveredAt) - new Date(e.assignedAt)) / 60000
  const promedioMin = (lista) => (lista.length ? lista.reduce((s, e) => s + minutosDe(e), 0) / lista.length : null)
  const completadas = completadasDe(delPeriodo)
  const tiempoMedio = promedioMin(completadas)
  const tiempoMedioAnterior = promedioMin(completadasDe(delAnterior))

  const porRepartidor = new Map()
  for (const e of completadas) {
    const r = porRepartidor.get(e.courierId) || { entregas: 0, minutos: 0, envios: 0 }
    const pedido = delPeriodo.find((p) => Number(p.id) === Number(e.orderId))
    r.entregas += 1
    r.minutos += minutosDe(e)
    r.envios += pedido ? dineroDe(pedido).envio : 0
    porRepartidor.set(e.courierId, r)
  }
  const nombres = useNombres([...porRepartidor.keys()], token)
  const repartidores = [...porRepartidor.entries()].sort((a, b) => b[1].entregas - a[1].entregas)

  const rango = RANGOS.find((r) => r.dias === dias)?.etiqueta
  const conComision = delPeriodo.find((p) => Number(p.commission) > 0 && Number(p.subtotal) > 0)
  const comisionPct = conComision ? Math.round((Number(conComision.commission) / Number(conComision.subtotal)) * 100) : null
  const hayAnterior = delAnterior.length > 0

  return (
    <section id="dashboard-pedidos" className="scroll-mt-28 space-y-4" aria-labelledby="titulo-dashboard">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 id="titulo-dashboard" className="text-lg font-bold text-slate-950 sm:text-xl">Resumen de pedidos</h3>
          <p className="mt-1 text-sm text-slate-500">
            Pedidos creados en los últimos {rango}, comparados con {contra}
          </p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Periodo del resumen">
          {RANGOS.map((r) => (
            <button
              key={r.dias}
              type="button"
              onClick={() => setDias(r.dias)}
              aria-pressed={dias === r.dias}
              className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                dias === r.dias
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'
              }`}
            >
              {r.etiqueta}
            </button>
          ))}
        </div>
      </div>

      {/* Lo principal: cuánto se ganó y de dónde sale */}
      <div className="grid gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 md:grid-cols-[1fr_1.4fr]">
        <div>
          <p className="text-sm font-medium text-emerald-900">Ganancia de J&D en los últimos {rango}</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-slate-950 sm:text-4xl">{dinero(actual.ganancia)}</p>
          <p className="mt-1 text-sm text-slate-700">
            {comisionPct != null ? `Comisión del ${comisionPct} % sobre los productos · ` : ''}
            {plural(actual.entregados, 'pedido entregado', 'pedidos entregados')}
          </p>
          {hayAnterior ? (
            <Variacion actual={actual.ganancia} anterior={anterior.ganancia} formato={dinero} contra={contra} />
          ) : (
            <p className="mt-1 text-xs text-slate-500">No hubo pedidos en {contra} para comparar.</p>
          )}
        </div>
        <div className="md:border-l md:border-emerald-200 md:pl-5">
          <p className="text-sm text-slate-700">
            De <strong>{dinero(actual.ventas)}</strong> cobrados a los clientes:
          </p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {SERIES_REPARTO.map((s) => (
              <li key={s.clave} className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
                  {s.etiqueta}
                </span>
                <span className="font-semibold tabular-nums text-slate-950">
                  {dinero(actual[s.clave])}
                  <span className="ml-1.5 text-xs font-normal text-slate-500">{porcentaje(actual[s.clave], actual.ventas)} %</span>
                </span>
              </li>
            ))}
          </ul>
          {actual.porCobrar > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              Además hay {dinero(actual.porCobrar)} en {plural(actual.enCurso, 'pedido en curso', 'pedidos en curso')} (aún no cuentan).
            </p>
          )}
        </div>
      </div>

      {/* Dinero */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Indicador etiqueta="Ventas (entregados)" valor={dinero(actual.ventas)} detalle="Todo lo cobrado, con envío">
          {hayAnterior && <Variacion actual={actual.ventas} anterior={anterior.ventas} formato={dinero} contra={contra} />}
        </Indicador>
        <Indicador
          etiqueta="Ganancia por pedido"
          valor={actual.gananciaPorPedido == null ? '—' : dinero(actual.gananciaPorPedido)}
          detalle="Lo que gana J&D en cada entrega"
        >
          {hayAnterior && anterior.gananciaPorPedido != null && actual.gananciaPorPedido != null && (
            <Variacion actual={actual.gananciaPorPedido} anterior={anterior.gananciaPorPedido} formato={dinero} contra={contra} />
          )}
        </Indicador>
        <Indicador etiqueta="Ticket promedio" valor={actual.ticket == null ? '—' : dinero(actual.ticket)} detalle="Lo que paga el cliente por pedido">
          {hayAnterior && anterior.ticket != null && actual.ticket != null && (
            <Variacion actual={actual.ticket} anterior={anterior.ticket} formato={dinero} contra={contra} />
          )}
        </Indicador>
        <Indicador
          etiqueta="Por cobrar (en curso)"
          valor={dinero(actual.porCobrar)}
          detalle={actual.enCurso ? `${plural(actual.enCurso, 'pedido', 'pedidos')} sin entregar todavía` : 'Ningún pedido pendiente'}
        />
        <Indicador
          etiqueta="Perdido por cancelaciones"
          valor={dinero(actual.perdido)}
          detalle={plural(actual.cancelados, 'pedido cancelado', 'pedidos cancelados')}
        >
          {hayAnterior && <Variacion actual={actual.perdido} anterior={anterior.perdido} formato={dinero} mejorSiBaja contra={contra} />}
        </Indicador>
      </div>

      {/* Operación */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador etiqueta="Pedidos recibidos" valor={entero(actual.pedidos)} detalle={`${decimal(actual.pedidos / dias)} por día en promedio`}>
          {hayAnterior && <Variacion actual={actual.pedidos} anterior={anterior.pedidos} formato={entero} contra={contra} />}
        </Indicador>
        <Indicador
          etiqueta="Tasa de entrega"
          valor={actual.tasaEntrega == null ? '—' : `${actual.tasaEntrega} %`}
          detalle={`De los pedidos terminados, ${plural(actual.cancelados, 'cancelado', 'cancelados')}`}
        >
          {hayAnterior && anterior.tasaEntrega != null && actual.tasaEntrega != null && (
            <Variacion actual={actual.tasaEntrega} anterior={anterior.tasaEntrega} formato={(v) => `${v} pts`} contra={contra} />
          )}
        </Indicador>
        <Indicador etiqueta="Tiempo medio de entrega" valor={duracion(tiempoMedio)} detalle="Desde que el repartidor acepta">
          {tiempoMedio != null && tiempoMedioAnterior != null && (
            <Variacion actual={Math.round(tiempoMedio)} anterior={Math.round(tiempoMedioAnterior)} formato={duracion} mejorSiBaja contra={contra} />
          )}
        </Indicador>
        <Indicador etiqueta="Entregas completadas" valor={entero(completadas.length)} detalle={plural(porRepartidor.size, 'repartidor activo', 'repartidores activos')} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <article className={`${tarjeta} lg:col-span-2`}>
          <h4 className="font-bold text-slate-950">Pedidos por día</h4>
          <Conclusion>
            {pedidosDelDia(mejorDiaPedidos) > 0 ? (
              <>
                Día con más pedidos: <strong>{diaLargo(mejorDiaPedidos.t)}</strong> con{' '}
                <strong>{plural(pedidosDelDia(mejorDiaPedidos), 'pedido', 'pedidos')}</strong> ({entero(mejorDiaPedidos.entregados)} entregados,{' '}
                {entero(mejorDiaPedidos.cancelados)} cancelados).
              </>
            ) : (
              'Sin pedidos en este periodo.'
            )}
          </Conclusion>
          <div className="mb-3">
            <Leyenda series={SERIES_PEDIDOS} totales={actual} />
          </div>
          <BarrasEnElTiempo
            titulo="Pedidos por día"
            buckets={porDia}
            series={SERIES_PEDIDOS}
            etiqueta={(b) => diaCorto(b.t)}
            tituloIntervalo={(b) => diaLargo(b.t)}
          />
        </article>

        <article className={tarjeta}>
          <h4 className="font-bold text-slate-950">Ventas por día y cómo se reparten</h4>
          <Conclusion>
            {mejorDiaVentas.ventas > 0 ? (
              <>
                Mejor día: <strong>{diaLargo(mejorDiaVentas.t)}</strong> con <strong>{dinero(mejorDiaVentas.ventas)}</strong>.
                Hubo ventas {plural(diasConVentas, 'día', 'días')} de {dias}.
              </>
            ) : (
              'Todavía no hay ventas en este periodo.'
            )}
          </Conclusion>
          <div className="mb-4 grid grid-cols-3 gap-3">
            <Cifra etiqueta="Ventas" valor={dinero(actual.ventas)} />
            <Cifra etiqueta="Ganancia J&D" valor={dinero(actual.ganancia)} />
            <Cifra etiqueta="Ganancia por día" valor={dinero(actual.ganancia / dias)} />
          </div>
          <div className="mb-3">
            <Leyenda series={SERIES_REPARTO} totales={actual} formato={dinero} />
          </div>
          <BarrasEnElTiempo
            titulo="Ventas por día"
            buckets={porDia}
            series={SERIES_REPARTO}
            etiqueta={(b) => diaCorto(b.t)}
            tituloIntervalo={(b) => diaLargo(b.t)}
            formatoValor={dinero}
          />
        </article>

        <article className={tarjeta}>
          <h4 className="font-bold text-slate-950">Horas con más pedidos</h4>
          <Conclusion>
            {horaPico.pedidos > 0 ? (
              <>
                Hora pico: <strong>{horaPico.t}:00 – {horaPico.t + 1}:00</strong> con{' '}
                <strong>{plural(horaPico.pedidos, 'pedido', 'pedidos')}</strong> ({porcentaje(horaPico.pedidos, actual.pedidos)} % del total).
                Conviene tener más repartidores a esa hora.
              </>
            ) : (
              'Sin pedidos en este periodo.'
            )}
          </Conclusion>
          <BarrasEnElTiempo
            titulo="Pedidos por hora del día"
            buckets={porHora}
            series={SERIE_HORAS}
            etiqueta={(b) => `${b.t}h`}
            tituloIntervalo={(b) => `${b.t}:00 – ${b.t + 1}:00`}
          />
        </article>

        <article className={tarjeta}>
          <h4 className="font-bold text-slate-950">Productos que más venden</h4>
          {topProductos.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Sin productos vendidos en este periodo.</p>
          ) : (
            <>
              <Conclusion>
                El más vendido es <strong>{topProductos[0][0]}</strong>: <strong>{dinero(topProductos[0][1].ventas)}</strong>, el{' '}
                {porcentaje(topProductos[0][1].ventas, ventasProductos)} % de las ventas.
              </Conclusion>
              <BarrasHorizontales
                color="#0aac23"
                formato={dinero}
                datos={topProductos.map(([nombre, p]) => ({
                  clave: nombre,
                  etiqueta: nombre,
                  detalle: `${plural(p.unidades, 'unidad', 'unidades')} · ${porcentaje(p.ventas, ventasProductos)} %`,
                  valor: Math.round(p.ventas * 100) / 100,
                }))}
              />
              <p className="mt-3 text-xs text-slate-500">Solo pedidos entregados, con el precio del catálogo.</p>
            </>
          )}
        </article>

        <article className={tarjeta}>
          <h4 className="font-bold text-slate-950">Entregas por repartidor</h4>
          {repartidores.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              {token ? 'Sin entregas completadas en este periodo.' : 'No disponible en la vista previa.'}
            </p>
          ) : (
            <>
              <Conclusion>
                <strong>{nombres[repartidores[0][0]] ?? `Repartidor #${repartidores[0][0]}`}</strong> hizo más entregas:{' '}
                <strong>{entero(repartidores[0][1].entregas)}</strong> ({porcentaje(repartidores[0][1].entregas, completadas.length)} % del total).
              </Conclusion>
              <BarrasHorizontales
                color="#257de0"
                datos={repartidores.map(([id, r]) => ({
                  clave: String(id),
                  etiqueta: nombres[id] ?? `Repartidor #${id}`,
                  detalle: `ganó ${dinero(r.envios)} en envíos · ${duracion(r.minutos / r.entregas)} por entrega`,
                  valor: r.entregas,
                }))}
              />
            </>
          )}
        </article>
      </div>
    </section>
  )
}

export default DashboardPedidos
