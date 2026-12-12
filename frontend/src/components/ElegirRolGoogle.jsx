import { useState } from 'react'
import { registrarConGoogle } from '../services/authService'

const OPCIONES = [
  {
    rol: 'CLIENTE',
    titulo: 'Cliente',
    detalle: 'Pido comida y sigo mis entregas.',
    icono: 'M3 3h2l2.4 12.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6',
  },
  {
    rol: 'REPARTIDOR',
    titulo: 'Repartidor',
    detalle: 'Acepto pedidos y los entrego.',
    icono: 'M3 7h11v11H3zM14 11h4l3 3v4h-7z',
  },
]

/** Primera vez con Google: el usuario elige si su cuenta es de cliente o de repartidor. */
function ElegirRolGoogle({ codigo, correo, nombre, alIniciarSesion, alCancelar }) {
  const [rol, setRol] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function crearCuenta(e) {
    e.preventDefault()
    if (!rol) {
      setError('Elige si eres cliente o repartidor.')
      return
    }
    setError('')
    setEnviando(true)
    try {
      alIniciarSesion(await registrarConGoogle(codigo, rol))
    } catch (err) {
      setError(err.message || 'No se pudo crear la cuenta con Google.')
      setEnviando(false)
    }
  }

  return (
    <form onSubmit={crearCuenta} className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
        <p className="font-semibold text-slate-900">{nombre || 'Cuenta de Google'}</p>
        <p className="text-slate-500">{correo}</p>
      </div>

      <fieldset>
        <legend className="mb-3 text-sm font-semibold text-slate-800">¿Cómo vas a usar J&amp;D Delivery?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {OPCIONES.map((o) => {
            const elegido = rol === o.rol
            return (
              <label
                key={o.rol}
                className={`flex cursor-pointer flex-col gap-2 rounded-xl border-2 p-4 transition focus-within:ring-4 focus-within:ring-blue-600/15 ${
                  elegido ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="rol-google"
                  value={o.rol}
                  checked={elegido}
                  onChange={() => setRol(o.rol)}
                  className="sr-only"
                />
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`h-6 w-6 ${elegido ? 'text-blue-700' : 'text-slate-500'}`} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d={o.icono} />
                </svg>
                <span className="font-semibold text-slate-900">{o.titulo}</span>
                <span className="text-xs leading-5 text-slate-500">{o.detalle}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={enviando}
        className="w-full rounded-xl bg-blue-700 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-900/15 transition hover:bg-blue-800 focus:outline-none focus:ring-4 focus:ring-blue-600/20 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {enviando ? 'Creando cuenta…' : 'Crear mi cuenta'}
      </button>
      <button
        type="button"
        onClick={alCancelar}
        className="w-full text-center text-sm font-semibold text-slate-500 transition hover:text-slate-800"
      >
        Cancelar
      </button>
    </form>
  )
}

export default ElegirRolGoogle
