// Resumen de las cuentas visibles en el panel de usuarios.
const ROLES = [
  { role: 'CUSTOMER', etiqueta: 'Clientes' },
  { role: 'DELIVERY_PERSON', etiqueta: 'Repartidores' },
]
const COLOR_ACTIVO = '#0aac23'
const COLOR_INACTIVO = '#94a3b8'

const entero = (valor) => new Intl.NumberFormat('es-EC').format(valor)
const plural = (n, uno, varios) => `${entero(n)} ${n === 1 ? uno : varios}`
const porcentaje = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : 0)

function Indicador({ etiqueta, valor, detalle }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-500">{etiqueta}</p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-950">{valor}</p>
      {detalle && <p className="mt-1 text-xs text-slate-500">{detalle}</p>}
    </article>
  )
}

function BarraEstado({ etiqueta, activos, inactivos }) {
  const total = activos + inactivos
  const porcentajeActivos = porcentaje(activos, total)

  return (
    <li>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold text-slate-900">{etiqueta}</span>
        <span className="text-xs text-slate-500">{plural(total, 'cuenta', 'cuentas')}</span>
      </div>
      <div
        className="flex h-3 overflow-hidden rounded bg-slate-100"
        role="img"
        aria-label={`${etiqueta}: ${activos} activos, ${inactivos} inactivos`}
      >
        {activos > 0 && (
          <span
            className="h-full"
            style={{ width: `${porcentajeActivos}%`, backgroundColor: COLOR_ACTIVO }}
          />
        )}
        {inactivos > 0 && (
          <span
            className="h-full"
            style={{ width: `${100 - porcentajeActivos}%`, backgroundColor: COLOR_INACTIVO }}
          />
        )}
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

function DashboardUsuarios({ cuentas }) {
  const activas = cuentas.filter((cuenta) => cuenta.active).length
  const clientes = cuentas.filter((cuenta) => cuenta.role === 'CUSTOMER')
  const repartidores = cuentas.filter((cuenta) => cuenta.role === 'DELIVERY_PERSON')
  const roles = ROLES.map((rol) => {
    const delRol = cuentas.filter((cuenta) => cuenta.role === rol.role)
    const activos = delRol.filter((cuenta) => cuenta.active).length
    return { ...rol, activos, inactivos: delRol.length - activos }
  }).filter((rol) => rol.activos + rol.inactivos > 0)

  return (
    <section className="space-y-4" aria-labelledby="titulo-dashboard-usuarios">
      <div>
        <h2 id="titulo-dashboard-usuarios" className="text-lg font-bold text-slate-950 sm:text-xl">
          Resumen de cuentas
        </h2>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Indicador
          etiqueta="Cuentas"
          valor={entero(cuentas.length)}
          detalle={`${plural(clientes.length, 'cliente', 'clientes')} · ${plural(repartidores.length, 'repartidor', 'repartidores')}`}
        />
        <Indicador
          etiqueta="Cuentas activas"
          valor={`${porcentaje(activas, cuentas.length)} %`}
          detalle={`${plural(activas, 'activa', 'activas')} · ${plural(cuentas.length - activas, 'inactiva', 'inactivas')}`}
        />
        <Indicador
          etiqueta="Usuarios habilitados"
          valor={entero(activas)}
          detalle="Pueden iniciar sesión"
        />
      </div>

      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-200/60">
        <h3 className="font-bold text-slate-950">Estado por tipo de cuenta</h3>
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
          {roles.map((rol) => (
            <BarraEstado
              key={rol.role}
              etiqueta={rol.etiqueta}
              activos={rol.activos}
              inactivos={rol.inactivos}
            />
          ))}
        </ul>
      </article>
    </section>
  )
}

export default DashboardUsuarios
