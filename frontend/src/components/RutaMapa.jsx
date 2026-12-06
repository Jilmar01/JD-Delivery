import { Polyline } from 'react-leaflet'
import { describirRuta } from '../services/rutasService'

/** Trazo de la ruta por calles: borde blanco + línea azul, para que resalte sobre el mapa. */
export function TrazoRuta({ ruta }) {
  if (!ruta?.puntos?.length) return null
  return (
    <>
      <Polyline positions={ruta.puntos} pathOptions={{ color: '#ffffff', weight: 9, opacity: 0.9 }} />
      <Polyline positions={ruta.puntos} pathOptions={{ color: '#1d4ed8', weight: 5, opacity: 0.9 }} />
    </>
  )
}

/** Recuadro sobre el mapa con la distancia y el tiempo estimado (o el aviso si falló). */
export function InfoRuta({ ruta, estado, reintentar, texto = 'Ruta del repartidor' }) {
  if (estado === 'sin-datos') return null

  const contenido = (() => {
    if (estado === 'error' && !ruta) {
      return (
        <>
          <span className="text-slate-600">No se pudo calcular el camino por calles.</span>
          <button
            type="button"
            onClick={reintentar}
            className="ml-2 font-semibold text-blue-700 underline-offset-2 hover:underline"
          >
            Reintentar
          </button>
        </>
      )
    }
    if (!ruta) return <span className="text-slate-600">Calculando el camino…</span>

    const { distancia, tiempo } = describirRuta(ruta)
    return (
      <>
        <span className="text-slate-500">{texto}</span>
        <span className="ml-2 font-bold text-slate-950">
          {distancia} · ≈ {tiempo}
        </span>
      </>
    )
  })()

  return (
    <p
      role="status"
      className="pointer-events-auto absolute right-3 top-3 z-[1000] max-w-[calc(100%-5rem)] rounded-xl bg-white/95 px-3 py-2 text-xs shadow"
    >
      {contenido}
    </p>
  )
}
