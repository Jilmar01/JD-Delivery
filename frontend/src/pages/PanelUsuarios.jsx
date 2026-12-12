import { useEffect, useState } from 'react'
import { cambiarEstadoCuenta, cambiarRolCuenta, obtenerCuentas } from '../services/usuariosService'
import DashboardUsuarios from '../components/DashboardUsuarios'
import ModalContrasena from '../components/ModalContrasena'

const ROLES = {
  CUSTOMER: { texto: 'Cliente', estilo: 'bg-blue-50 text-blue-800 ring-blue-200' },
  DELIVERY_PERSON: { texto: 'Repartidor', estilo: 'bg-orange-50 text-orange-800 ring-orange-200' },
}

const FILTROS = [
  { id: 'todos', texto: 'Todos' },
  { id: 'CUSTOMER', texto: 'Clientes' },
  { id: 'DELIVERY_PERSON', texto: 'Repartidores' },
]
const ESTADOS = [
  { id: 'todos', texto: 'Todos' },
  { id: 'activos', texto: 'Activos' },
  { id: 'inactivos', texto: 'Inactivos' },
]
const PERIODOS = [
  { dias: 7, etiqueta: '7 días' },
  { dias: 30, etiqueta: '30 días' },
  { dias: 90, etiqueta: '90 días' },
]
const botonPeriodo = (activo) =>
  `rounded-lg border px-3 py-2 text-sm font-medium transition ${
    activo
      ? 'border-blue-600 bg-blue-600 text-white'
      : 'border-slate-300 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'
  }`

const fecha = (valor) => (valor ? new Date(valor).toLocaleDateString('es-EC') : '—')

/** Interruptor accesible para activar o desactivar una cuenta. */
function Interruptor({ activo, ocupado, etiqueta, alCambiar }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      disabled={ocupado}
      onClick={alCambiar}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition focus:outline-none focus:ring-4 focus:ring-blue-600/20 disabled:cursor-wait disabled:opacity-60 ${
        activo ? 'bg-emerald-600' : 'bg-slate-300'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${
          activo ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  )
}

/**
 * Panel del administrador para activar o desactivar clientes y repartidores.
 * Una cuenta desactivada no puede iniciar sesión.
 */
function PanelUsuarios({ usuario, alCerrarSesion }) {
  const [cuentas, setCuentas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [estado, setEstado] = useState('todos')
  const [dias, setDias] = useState(30)
  const [busqueda, setBusqueda] = useState('')
  const [ocupados, setOcupados] = useState({})
  const [version, setVersion] = useState(0)
  const [cuentaContrasena, setCuentaContrasena] = useState(null)

  useEffect(() => {
    let activo = true
    obtenerCuentas(usuario.token)
      .then((datos) => {
        if (!activo) return
        setCuentas(datos)
        setError('')
      })
      .catch((err) => {
        if (!activo) return
        setError(err.message || 'No se pudieron cargar las cuentas.')
        if (err.status === 401) alCerrarSesion?.(err.message)
      })
      .finally(() => {
        if (activo) setCargando(false)
      })
    return () => {
      activo = false
    }
  }, [alCerrarSesion, usuario.token, version])

  async function alternar(cuenta) {
    const nuevoEstado = !cuenta.active
    setOcupados((o) => ({ ...o, [cuenta.id]: true }))
    setAviso('')
    setError('')
    try {
      const actualizada = await cambiarEstadoCuenta(cuenta.id, nuevoEstado, usuario.token)
      setCuentas((lista) => lista.map((c) => (c.id === cuenta.id ? { ...c, ...actualizada } : c)))
      setAviso(`${cuenta.username} ahora está ${nuevoEstado ? 'activo' : 'inactivo'}.`)
    } catch (err) {
      setError(err.message || 'No se pudo cambiar el estado de la cuenta.')
      if (err.status === 401) alCerrarSesion?.(err.message)
    } finally {
      setOcupados((o) => {
        const resto = { ...o }
        delete resto[cuenta.id]
        return resto
      })
    }
  }

  // Rol y estado filtran el resumen y la tabla; la búsqueda solo la tabla
  const filtradas = cuentas.filter(
    (c) =>
      (filtro === 'todos' || c.role === filtro) &&
      (estado === 'todos' || c.active === (estado === 'activos'))
  )
  async function cambiarRol(cuenta, nuevoRol) {
    if (nuevoRol === cuenta.role) return
    const confirmado = window.confirm(
      `¿Cambiar a ${cuenta.username} de ${ROLES[cuenta.role]?.texto} a ${ROLES[nuevoRol]?.texto}?\n\n` +
        'Verá la nueva vista la próxima vez que inicie sesión.'
    )
    if (!confirmado) return

    setOcupados((o) => ({ ...o, [cuenta.id]: true }))
    setAviso('')
    setError('')
    try {
      const actualizada = await cambiarRolCuenta(cuenta.id, nuevoRol, usuario.token)
      setCuentas((lista) => lista.map((c) => (c.id === cuenta.id ? { ...c, ...actualizada } : c)))
      setAviso(`${cuenta.username} ahora es ${ROLES[nuevoRol]?.texto.toLowerCase()}.`)
    } catch (err) {
      setError(err.message || 'No se pudo cambiar el rol.')
      if (err.status === 401) alCerrarSesion?.(err.message)
    } finally {
      setOcupados((o) => {
        const resto = { ...o }
        delete resto[cuenta.id]
        return resto
      })
    }
  }

  const texto = busqueda.trim().toLowerCase()
  const visibles = filtradas.filter(
    (c) => !texto || c.username.toLowerCase().includes(texto) || c.email.toLowerCase().includes(texto)
  )
  const etiquetaPeriodo = PERIODOS.find((p) => p.dias === dias)?.etiqueta
  const hayFiltros = filtro !== 'todos' || estado !== 'todos' || dias !== 30

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-8 sm:py-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Administración</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Usuarios</h1>
        <p className="mt-1 text-sm text-slate-500">
          Activa o desactiva clientes y repartidores, cambia su rol o asígnales una nueva contraseña. Una cuenta inactiva no puede iniciar sesión.
        </p>
      </div>

      {/* 1. Filtros */}
      <section
        aria-labelledby="titulo-filtros-usuarios"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-200/60 sm:px-7"
      >
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <h2
            id="titulo-filtros-usuarios"
            className="w-full text-sm font-bold uppercase tracking-wider text-slate-500 lg:w-auto lg:self-center"
          >
            Filtros
          </h2>

          <div>
            <p id="etiqueta-rol" className="mb-1.5 text-xs font-medium text-slate-500">Rol</p>
            <div role="group" aria-labelledby="etiqueta-rol" className="flex gap-1 rounded-xl bg-slate-100 p-1">
              {FILTROS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filtro === f.id}
                  onClick={() => setFiltro(f.id)}
                  className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                    filtro === f.id ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.texto}
                </button>
              ))}
            </div>
          </div>

          <label className="block text-xs font-medium text-slate-500">
            <span className="mb-1.5 block">Estado</span>
            <select
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15"
            >
              {ESTADOS.map((e) => (
                <option key={e.id} value={e.id}>{e.texto}</option>
              ))}
            </select>
          </label>

          <div>
            <p id="etiqueta-periodo-usuarios" className="mb-1.5 text-xs font-medium text-slate-500">
              Periodo de registros
            </p>
            <div className="flex gap-2" role="group" aria-labelledby="etiqueta-periodo-usuarios">
              {PERIODOS.map((p) => (
                <button
                  key={p.dias}
                  type="button"
                  onClick={() => setDias(p.dias)}
                  aria-pressed={dias === p.dias}
                  className={botonPeriodo(dias === p.dias)}
                >
                  {p.etiqueta}
                </button>
              ))}
            </div>
          </div>

          <div className="ml-auto flex gap-2">
            {hayFiltros && (
              <button
                type="button"
                onClick={() => {
                  setFiltro('todos')
                  setEstado('todos')
                  setDias(30)
                }}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                Limpiar filtros
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCargando(true)
                setVersion((v) => v + 1)
              }}
              disabled={cargando}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:cursor-wait disabled:opacity-60"
            >
              {cargando ? 'Cargando…' : 'Actualizar'}
            </button>
          </div>
        </div>
      </section>

      {(error || aviso) && (
        <p
          role={error ? 'alert' : 'status'}
          className={`rounded-xl border p-3 text-sm ${
            error ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {error || aviso}
        </p>
      )}

      {/* 2. Gráficos */}
      {!cargando && cuentas.length > 0 && (
        <DashboardUsuarios cuentas={filtradas} dias={dias} etiquetaPeriodo={etiquetaPeriodo} />
      )}

      {/* 3. Datos */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/70">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 px-5 py-5 sm:px-7">
          <div>
            <h2 className="text-lg font-bold text-slate-950 sm:text-xl">Cuentas</h2>
            <p className="mt-1 text-sm text-slate-500">Usa el interruptor para activar o desactivar cada cuenta.</p>
          </div>
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por usuario o correo"
            aria-label="Buscar por usuario o correo"
            className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-600/15"
          />
        </div>

        {cargando ? (
          <p className="p-6 text-sm text-slate-500">Cargando cuentas…</p>
        ) : visibles.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No hay cuentas que coincidan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Usuario</th>
                  <th className="px-5 py-3">Correo</th>
                  <th className="px-5 py-3">Rol</th>
                  <th className="px-5 py-3">Registrado</th>
                  <th className="px-5 py-3">Estado</th>
                  <th className="px-5 py-3">Contraseña</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibles.map((c) => (
                  <tr key={c.id} className={c.active ? '' : 'bg-slate-50/60'}>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{c.username}</p>
                      <p className="text-xs text-slate-500">#{c.id}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-700">{c.email}</td>
                    <td className="px-5 py-3">
                      <select
                        value={c.role}
                        disabled={Boolean(ocupados[c.id])}
                        onChange={(e) => cambiarRol(c, e.target.value)}
                        aria-label={`Rol de ${c.username}`}
                        className={`cursor-pointer rounded-full border-0 py-1 pl-2.5 pr-7 text-xs font-semibold ring-1 focus:outline-none focus:ring-2 focus:ring-blue-600/40 disabled:cursor-wait disabled:opacity-60 ${ROLES[c.role]?.estilo ?? ''}`}
                      >
                        {Object.entries(ROLES).map(([valor, r]) => (
                          <option key={valor} value={valor}>
                            {r.texto}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{fecha(c.createdAt)}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Interruptor
                          activo={c.active}
                          ocupado={Boolean(ocupados[c.id])}
                          etiqueta={`${c.active ? 'Desactivar' : 'Activar'} a ${c.username}`}
                          alCambiar={() => alternar(c)}
                        />
                        <span className={`text-sm font-semibold ${c.active ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {c.active ? 'Activo' : 'Inactivo'}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAviso('')
                          setError('')
                          setCuentaContrasena(c)
                        }}
                        className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                      >
                        Cambiar contraseña
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          Mostrando {visibles.length} de {cuentas.length} cuentas.
        </p>
      </section>

      {cuentaContrasena && (
        <ModalContrasena
          cuenta={cuentaContrasena}
          token={usuario.token}
          alCerrar={() => setCuentaContrasena(null)}
          alGuardar={(c) => {
            setCuentaContrasena(null)
            setAviso(`Contraseña de ${c.username} actualizada.`)
          }}
        />
      )}
    </main>
  )
}

export default PanelUsuarios
