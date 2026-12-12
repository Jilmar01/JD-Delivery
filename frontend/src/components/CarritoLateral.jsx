import { useEffect, useRef } from 'react'
import { formatoMoneda } from '../utils/catalogo'

const dinero = (centavos) => formatoMoneda.format(centavos / 100)

/**
 * Carrito como menú lateral desplegable (derecha).
 * Muestra los productos, el envío y el total; si aún no hay punto de entrega
 * ofrece "Seleccionar ubicación", y con ubicación permite ir al pago.
 */
function CarritoLateral({
  abierto,
  alCerrar,
  productos,
  subtotalCentavos,
  envioCentavos,
  totalCentavos,
  alCambiarCantidad,
  ubicacion,
  direccion,
  alElegirUbicacion,
  alPagar,
  error,
  errorCatalogo,
}) {
  const botonCerrarRef = useRef(null)

  // Escape cierra el carrito; al abrirlo el foco va al botón de cerrar
  useEffect(() => {
    if (!abierto) return undefined
    botonCerrarRef.current?.focus()
    const alPresionar = (e) => {
      if (e.key === 'Escape') alCerrar()
    }
    window.addEventListener('keydown', alPresionar)
    return () => window.removeEventListener('keydown', alPresionar)
  }, [abierto, alCerrar])

  const vacio = productos.length === 0
  const hayUbicacion = Boolean(ubicacion && direccion?.trim())

  return (
    <div
      className={`fixed inset-0 z-[1500] ${abierto ? '' : 'pointer-events-none'}`}
      aria-hidden={!abierto}
    >
      <div
        onClick={alCerrar}
        className={`absolute inset-0 bg-slate-950/40 transition-opacity duration-300 ${
          abierto ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="carrito-titulo"
        inert={!abierto}
        className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-2xl transition-transform duration-300 ${
          abierto ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 id="carrito-titulo" className="text-lg font-bold text-slate-950">
              Tu carrito
            </h2>
            <p className="text-xs text-slate-500">
              {vacio
                ? 'Aún no agregas productos'
                : `${productos.reduce((n, p) => n + p.cantidad, 0)} productos`}
            </p>
          </div>
          <button
            ref={botonCerrarRef}
            type="button"
            onClick={alCerrar}
            aria-label="Cerrar carrito"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus:ring-4 focus:ring-blue-600/15"
          >
            ×
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {errorCatalogo && (
            <p className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-700">
              No se pudo cargar el catálogo: {errorCatalogo}
            </p>
          )}

          {vacio ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
              Tu carrito está vacío. Agrega productos con el botón +.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {productos.map((comida) => (
                <li key={comida.idLocal} className="flex items-center gap-3 py-3">
                  <img src={comida.imagen} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">{comida.nombre}</p>
                    <p className="text-xs text-slate-500">{formatoMoneda.format(comida.precioDemo)} c/u</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => alCambiarCantidad(comida, -1)}
                        aria-label={`Disminuir cantidad de ${comida.nombre}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-slate-50"
                      >
                        −
                      </button>
                      <span className="min-w-5 text-center text-sm font-semibold text-slate-800">
                        {comida.cantidad}
                      </span>
                      <button
                        type="button"
                        onClick={() => alCambiarCantidad(comida, 1)}
                        disabled={comida.cantidad >= (comida.stock ?? Infinity)}
                        aria-label={`Aumentar cantidad de ${comida.nombre}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-700 text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-slate-700">
                    {dinero(Math.round(comida.precioDemo * 100) * comida.cantidad)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <footer className="space-y-4 border-t border-slate-100 px-5 py-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Entregar en</p>
            {hayUbicacion ? (
              <div className="mt-1 flex items-start justify-between gap-3">
                <p className="line-clamp-2 text-sm text-slate-800">{direccion}</p>
                <button
                  type="button"
                  onClick={alElegirUbicacion}
                  className="shrink-0 text-sm font-semibold text-blue-700 hover:underline"
                >
                  Cambiar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={alElegirUbicacion}
                className="mt-2 w-full rounded-xl border border-blue-200 bg-white px-4 py-2.5 text-sm font-semibold text-blue-800 transition hover:bg-blue-50 focus:outline-none focus:ring-4 focus:ring-blue-600/15"
              >
                📍 Seleccionar ubicación
              </button>
            )}
          </div>

          <dl className="space-y-1 text-sm">
            <div className="flex justify-between text-slate-600">
              <dt>Productos</dt>
              <dd className="tabular-nums">{dinero(subtotalCentavos)}</dd>
            </div>
            <div className="flex justify-between text-slate-600">
              <dt>Envío</dt>
              <dd className="tabular-nums">{dinero(envioCentavos)}</dd>
            </div>
            <div className="flex justify-between text-lg font-bold text-slate-950">
              <dt>Total</dt>
              <dd className="tabular-nums">{dinero(totalCentavos)}</dd>
            </div>
          </dl>

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={alPagar}
            disabled={vacio || !hayUbicacion}
            className="w-full rounded-xl bg-blue-700 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-900/15 transition hover:bg-blue-800 focus:outline-none focus:ring-4 focus:ring-blue-600/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {vacio ? 'Agrega productos para pedir' : !hayUbicacion ? 'Elige dónde entregar' : 'Continuar al pago'}
          </button>
        </footer>
      </aside>
    </div>
  )
}

export default CarritoLateral
