import { useEffect } from 'react'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useRuta } from '../hooks/useRuta'
import { InfoRuta, TrazoRuta } from './RutaMapa'
import MarcadorAnimado from './MarcadorAnimado'

const crearIcono = (texto, borde) =>
  L.divIcon({
    html: `<span style="display:flex;width:34px;height:34px;align-items:center;justify-content:center;border-radius:9999px;background:#fff;border:3px solid ${borde};font-size:18px;box-shadow:0 1px 5px rgba(0,0,0,.4)">${texto}</span>`,
    className: '',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  })

const iconoRepartidor = crearIcono('🛵', '#1d4ed8')
const iconoDestino = crearIcono('🏠', '#059669')

// Encuadra destino, repartidor y camino cuando llega una ruta nueva; mientras el
// repartidor avanza solo se desplaza el mapa si sale de la vista (sin zoom en cada paso).
function Encuadrar({ destino, repartidor, camino }) {
  const mapa = useMap()
  const hayRepartidor = Boolean(repartidor)

  useEffect(() => {
    if (repartidor) {
      mapa.fitBounds(
        [[destino.lat, destino.lng], [repartidor.lat, repartidor.lng], ...(camino?.puntos ?? [])],
        { padding: [48, 48], maxZoom: 16, animate: true }
      )
    } else {
      mapa.setView([destino.lat, destino.lng], 15)
    }
  }, [mapa, destino.lat, destino.lng, hayRepartidor, camino]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (repartidor && !mapa.getBounds().pad(-0.1).contains([repartidor.lat, repartidor.lng])) {
      mapa.panTo([repartidor.lat, repartidor.lng], { animate: true })
    }
  }, [mapa, repartidor?.lat, repartidor?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}

/**
 * El único mapa que ve el cliente mientras su pedido está en progreso:
 *  - buscando repartidor: su dirección de entrega y el aviso de búsqueda;
 *  - con repartidor: además la posición del repartidor y el camino por calles.
 */
function MapaSeguimiento({ destino, repartidor, direccion, buscando = false }) {
  // Camino real por calles desde el repartidor hasta la dirección de entrega
  const { ruta, camino, estado, reintentar } = useRuta(repartidor, destino)

  if (!Number.isFinite(destino?.lat) || !Number.isFinite(destino?.lng)) return null

  return (
    <div className="relative isolate z-0 h-64 w-full overflow-hidden rounded-2xl border border-slate-200 sm:h-72">
      <MapContainer
        center={[destino.lat, destino.lng]}
        zoom={15}
        scrollWheelZoom={false}
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Encuadrar destino={destino} repartidor={repartidor} camino={camino} />
        <TrazoRuta ruta={ruta} />

        <Marker position={[destino.lat, destino.lng]} icon={iconoDestino}>
          <Popup>Tu dirección de entrega{direccion ? `: ${direccion}` : ''}</Popup>
        </Marker>

        {repartidor && (
          <MarcadorAnimado posicion={repartidor} icono={iconoRepartidor} camino={camino} popup="Tu repartidor" />
        )}
      </MapContainer>

      {repartidor && <InfoRuta ruta={ruta} estado={estado} reintentar={reintentar} texto="Tu repartidor está a" />}

      {!repartidor && (
        <p
          role="status"
          className="absolute inset-x-3 bottom-3 z-[1000] flex items-center justify-center gap-2 rounded-xl bg-white/95 px-3 py-2 text-center text-xs font-semibold text-slate-700 shadow"
        >
          {buscando && (
            <span
              aria-hidden="true"
              className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700"
            />
          )}
          {buscando ? 'Buscando un repartidor cercano para tu pedido…' : 'Esperando la ubicación del repartidor…'}
        </p>
      )}
    </div>
  )
}

export default MapaSeguimiento
