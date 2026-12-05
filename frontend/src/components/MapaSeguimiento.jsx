import { useEffect } from 'react'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const crearIcono = (texto, borde) =>
  L.divIcon({
    html: `<span style="display:flex;width:34px;height:34px;align-items:center;justify-content:center;border-radius:9999px;background:#fff;border:3px solid ${borde};font-size:18px;box-shadow:0 1px 5px rgba(0,0,0,.4)">${texto}</span>`,
    className: '',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  })

const iconoRepartidor = crearIcono('🛵', '#1d4ed8')
const iconoDestino = crearIcono('🏠', '#059669')

// Encuadra el destino y al repartidor para que ambos se vean siempre
function Encuadrar({ destino, repartidor }) {
  const mapa = useMap()

  useEffect(() => {
    if (repartidor) {
      mapa.fitBounds(
        [
          [destino.lat, destino.lng],
          [repartidor.lat, repartidor.lng],
        ],
        { padding: [48, 48], maxZoom: 16, animate: true }
      )
    } else {
      mapa.setView([destino.lat, destino.lng], 15)
    }
  }, [mapa, destino.lat, destino.lng, repartidor?.lat, repartidor?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}

/**
 * Mapa que ve el cliente mientras espera: su dirección de entrega y la posición del
 * repartidor, que se actualiza cada ~10 s mientras la entrega está en curso.
 */
function MapaSeguimiento({ destino, repartidor, direccion }) {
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
        <Encuadrar destino={destino} repartidor={repartidor} />

        <Marker position={[destino.lat, destino.lng]} icon={iconoDestino}>
          <Popup>Tu dirección de entrega{direccion ? `: ${direccion}` : ''}</Popup>
        </Marker>

        {repartidor && (
          <Marker position={[repartidor.lat, repartidor.lng]} icon={iconoRepartidor}>
            <Popup>Tu repartidor</Popup>
          </Marker>
        )}
      </MapContainer>

      {!repartidor && (
        <p className="absolute inset-x-3 bottom-3 z-[1000] rounded-xl bg-white/95 px-3 py-2 text-center text-xs font-semibold text-slate-600 shadow">
          Esperando la ubicación del repartidor…
        </p>
      )}
    </div>
  )
}

export default MapaSeguimiento
