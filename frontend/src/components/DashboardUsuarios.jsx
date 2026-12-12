import { useState } from 'react'
import { BarrasEnElTiempo, Leyenda, Variacion } from './GraficosMonitoreo'

// Dashboard de cuentas del administrador.
// Colores validados para daltonismo: clientes azul, repartidores naranja (con leyenda y valores).
// Activo/inactivo es un estado: verde con texto "Activos", gris con texto "Inactivos".
const SERIES_ROLES = [
  { clave: 'clientes', etiqueta: 'Clientes', color: '#257de0' },
  { clave: 'repartidores', etiqueta: 'Repartidores', color: '#f18a59' },
]
const ROLES = [
  { role: 'CUSTOMER', clave: 'clientes', etiqueta: 'Clientes' },
  { role: 'DELIVERY_PERSON', clave: 'repartidores', etiqueta: 'Repartidores' },
]
const COLOR_ACTIVO = '#0aac23'
const COLOR_INACTIVO = '#94a3b8'

const DIA_MS = 24 * 60 * 60 * 1000
const entero = (valor) => new Intl.NumberFormat('es-EC').format(valor)
const diaCorto = (ms) => new Date(ms).toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit' })
const diaLargo = (ms) => new Date(ms).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })
const plural = (n, uno, varios) => `${entero(n)} ${n === 1 ? uno : varios}`
const porcentaje = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : 0)
const inicioDeHoy = () => {
  const fecha = new Date()
  fecha.setHours(0, 0, 0, 0)
  return fecha.getTime()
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

/** Barra 100 % de activos e inactivos de un rol, con los números escritos. */
function BarraEstado({ etiqueta, activos, inactivos }) {
  const total = activos + inactivos
  const segmentos = [
    { clave: 'activos', texto: 'Activos', valor: activos, color: COLOR_ACTIVO },
    { clave: 'inactivos', texto: 'Inactivos', valor: inactivos, color: COLOR_INACTIVO },
  ].filter((s) => s.valor > 0)

  return (
    <li>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold text-slate-900">{etiqueta}</span>
        <span className="text-xs text-slate-500">{plural(total, 'cuenta', 'cuentas')}</span>
      </div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded bg-slate-100" role="img" aria-label={`${etiqueta}: ${activos} activos, ${inactivos} inactivos`}>
        {segmentos.map((s) => (
          <span
            key={s.clave}
            className="block h-full first:rounded-l last:rounded-r"
            style={{ width: `${(s.valor / total) * 100}%`, backgroundColor: s.color }}
            title={`${s.texto}: ${s.valor} (${porcentaje(s.valor, total)} %)`}
          />
        ))}
      </div>
      <p className="mt-1.5 flex gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR_ACTIVO }} />
          Activos <strong className="tabular-nums text-slate-900">{entero(activos)}</strong>
          <span className="text-slate-400">{porcentaje(activos, total)} %</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR_INACTIVO }} />
          Inactivos <strong className="tabular-nums text-slate-900">{entero(inactivos)}</strong>
          <span className="text-slate-400">{porcentaje(inactivos, total)} %</span>
        </span>
      </p>
    </li>
  )
}

/**
 * Resumen de las cuentas que dejan pasar los filtros del panel de usuarios.
 * `dias`: periodo de los registros nuevos (y del periodo anterior para comparar).
 */
function DashboardUsuarios({ cuentas, dias, etiquetaPeriodo }) {
  const [hoy] = useState(inicioDeHoy)
  const desde = hoy - (dias - 1) * DIA_MS
  const desdeAnterior = desde - dias * DIA_MS
  const creada = (c) => new Date(c.createdAt).getTime()

  const activas = cuentas.filter((c) => c.active).length
  const nuevas = cuentas.filter((c) => creada(c) >= desde)
  const nuevasAnterior = cuentas.filter((c) => creada(c) >= desdeAnterior && creada(c) < desde).length
  const contra = `los ${dias} días anteriores`

  const porDia = Array.from({ length: dias }, (_, i) => ({ t: desde + i * DIA_MS, clientes: 0, repartidores: 0 }))
  for (const c of nuevas) {
    const fecha = new Date(c.createdAt)
    fecha.setHours(0, 0, 0, 0)
    const dia = porDia[Math.round((fecha.getTime() - desde) / DIA_MS)]
    if (!dia) continue
    if (c.role === 'CUSTOMER') dia.clientes += 1
    else if (c.role === 'DELIVERY_PERSON') dia.repartidores += 1
  }
  const totalesNuevas = {
    clientes: nuevas.filter((c) => c.role === 'CUSTOMER').length,
    repartidores: nuevas.filter((c) => c.role === 'DELIVERY_PERSON').length,
  }
  const registrosDe = (d) => d.clientes + d.repartidores
  const mejorDia = porDia.reduce((m, d) => (registrosDe(d) > registrosDe(m) ? d : m), porDia[0])

  const roles = ROLES.map((r) => {
    const delRol = cuentas.filter((c) => c.role === r.role)
    const activos = delRol.filter((c) => c.active).length
    return { ...r, activos, inactivos: delRol.length - activos }
  }).filter((r) => r.activos + r.inactivos > 0)

  const clientes = cuentas.filter((c) => c.role === 'CUSTOMER').length
  const repartidores = cuentas.length - clientes
  const repartidoresActivos = roles.find((r) => r.role === 'DELIVERY_PERSON')?.activos ?? 0
  const clientesActivos = roles.find((r) => r.role === 'CUSTOMER')?.activos ?? 0

  return (
    <section className="space-y-4" aria-labelledby="titulo-dashboard-usuarios">
      <div>
        <h2 id="titulo-dashboard-usuarios" className="text-lg font-bold text-slate-950 sm:text-xl">
          Resumen de cuentas
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Registros nuevos de los últimos {etiquetaPeriodo}, comparados con {contra}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          etiqueta="Cuentas"
          valor={entero(cuentas.length)}
          detalle={`${plural(clientes, 'cliente', 'clientes')} · ${plural(repartidores, 'repartidor', 'repartidores')}`}
        />
        <Indicador
          etiqueta="Cuentas activas"
          valor={`${porcentaje(activas, cuentas.length)} %`}
          detalle={`${plural(activas, 'activa', 'activas')} · ${plural(cuentas.length - activas, 'inactiva', 'inactivas')}`}
        />
        <Indicador
          etiqueta="Repartidores disponibles"
          valor={entero(repartidoresActivos)}
          detalle={`Pueden iniciar sesión · ${plural(clientesActivos, 'cliente activo', 'clientes activos')}`}
        />
        <Indicador
          etiqueta={`Registros en ${etiquetaPeriodo}`}
          valor={entero(nuevas.length)}
          detalle={`${(nuevas.length / dias).toLocaleString('es-EC', { maximumFractionDigits: 1 })} por día en promedio`}
        >
          <Variacion actual={nuevas.length} anterior={nuevasAnterior} formato={entero} contra={contra} />
        </Indicador>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <article className={tarjeta}>
          <h3 className="font-bold text-slate-950">Registros por día</h3>
          <p className="mb-4 mt-1 text-sm text-slate-700">
            {registrosDe(mejorDia) > 0 ? (
              <>
                Día con más registros: <strong>{diaLargo(mejorDia.t)}</strong> con{' '}
                <strong>{plural(registrosDe(mejorDia), 'cuenta nueva', 'cuentas nuevas')}</strong>.
              </>
            ) : (
              'No hubo registros nuevos en este periodo.'
            )}
          </p>
          <div className="mb-3">
            <Leyenda series={SERIES_ROLES} totales={totalesNuevas} />
          </div>
          <BarrasEnElTiempo
            titulo="Registros por día"
            buckets={porDia}
            series={SERIES_ROLES}
            etiqueta={(b) => diaCorto(b.t)}
            tituloIntervalo={(b) => diaLargo(b.t)}
          />
        </article>

        <article className={tarjeta}>
          <h3 className="font-bold text-slate-950">Activos e inactivos por rol</h3>
          <p className="mb-4 mt-1 text-sm text-slate-700">
            {cuentas.length === 0 ? (
              'No hay cuentas con estos filtros.'
            ) : activas === cuentas.length ? (
              'Todas las cuentas están activas.'
            ) : (
              <>
                Hay <strong>{plural(cuentas.length - activas, 'cuenta desactivada', 'cuentas desactivadas')}</strong>: no pueden iniciar sesión.
              </>
            )}
          </p>
          <ul className="space-y-5">
            {roles.map((r) => (
              <BarraEstado key={r.role} etiqueta={r.etiqueta} activos={r.activos} inactivos={r.inactivos} />
            ))}
          </ul>
        </article>
      </div>
    </section>
  )
}

export default DashboardUsuarios
