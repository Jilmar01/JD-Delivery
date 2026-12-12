import { useEffect, useState } from 'react'
import { cambiarContrasenaCuenta } from '../services/usuariosService'

const campo =
  'w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-600/15'

// Contraseña aleatoria de 12 caracteres (sin caracteres confusos como 0/O o 1/l)
function generarContrasena() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const valores = crypto.getRandomValues(new Uint32Array(12))
  return Array.from(valores, (v) => letras[v % letras.length]).join('')
}

/**
 * El administrador asigna una nueva contraseña a un cliente o repartidor.
 * La contraseña actual nunca se muestra: el servidor solo guarda su hash.
 */
function ModalContrasena({ cuenta, token, alCerrar, alGuardar }) {
  const [contrasena, setContrasena] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [mostrar, setMostrar] = useState(false)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    const alPresionar = (e) => {
      if (e.key === 'Escape' && !guardando) alCerrar()
    }
    window.addEventListener('keydown', alPresionar)
    return () => window.removeEventListener('keydown', alPresionar)
  }, [alCerrar, guardando])

  async function guardar(e) {
    e.preventDefault()
    setError('')
    if (contrasena.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (contrasena !== confirmacion) {
      setError('Las contraseñas no coinciden.')
      return
    }
    setGuardando(true)
    try {
      await cambiarContrasenaCuenta(cuenta.id, contrasena, token)
      alGuardar(cuenta)
    } catch (err) {
      setError(err.message || 'No se pudo cambiar la contraseña.')
      setGuardando(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !guardando) alCerrar()
      }}
    >
      <form
        onSubmit={guardar}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-modal-contrasena"
        className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div>
          <h2 id="titulo-modal-contrasena" className="text-lg font-bold text-slate-950">
            Cambiar contraseña
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {cuenta.username} · {cuenta.email}
          </p>
        </div>

        <p className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-900">
          La contraseña actual no se puede ver: se guarda cifrada. Escribe una nueva y compártela con el usuario.
        </p>

        <label className="block text-sm font-semibold text-slate-700">
          Nueva contraseña
          <input
            type={mostrar ? 'text' : 'password'}
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
            autoComplete="new-password"
            placeholder="Mínimo 8 caracteres"
            autoFocus
            className={`${campo} mt-1.5 font-normal`}
          />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Repite la contraseña
          <input
            type={mostrar ? 'text' : 'password'}
            value={confirmacion}
            onChange={(e) => setConfirmacion(e.target.value)}
            autoComplete="new-password"
            className={`${campo} mt-1.5 font-normal`}
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={mostrar}
              onChange={(e) => setMostrar(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Mostrar
          </label>
          <button
            type="button"
            onClick={() => {
              const nueva = generarContrasena()
              setContrasena(nueva)
              setConfirmacion(nueva)
              setMostrar(true)
            }}
            className="rounded-lg px-2 py-1 text-sm font-semibold text-blue-700 hover:bg-blue-50"
          >
            Generar una segura
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={alCerrar}
            disabled={guardando}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60"
          >
            {guardando ? 'Guardando…' : 'Guardar contraseña'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default ModalContrasena
