import { useEffect, useState } from 'react'
import { obtenerProductos, obtenerTarifas } from '../services/pedidosService'
import { COMIDAS_DEMO } from '../utils/catalogo'

const ENVIO_POR_DEFECTO = 1.5

/**
 * Catálogo para el cliente: fotos y categorías del frontend + id, precio y stock reales
 * de la tabla products (order-service). También trae el costo de envío.
 * Si el servicio no responde, se muestran los productos pero no se puede pedir.
 */
export function useCatalogo(token) {
  const [productos, setProductos] = useState(null)
  const [tarifas, setTarifas] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelado = false
    Promise.all([obtenerProductos(), obtenerTarifas(token)])
      .then(([listaProductos, nuevasTarifas]) => {
        if (cancelado) return
        setProductos(listaProductos)
        setTarifas(nuevasTarifas)
        setError('')
      })
      .catch((err) => {
        if (!cancelado) setError(err.message || 'No se pudo cargar el catálogo.')
      })
    return () => {
      cancelado = true
    }
  }, [token])

  const porNombre = new Map((productos ?? []).map((p) => [p.name.toLowerCase(), p]))
  const comidas = productos
    ? COMIDAS_DEMO.flatMap((comida) => {
        const real = porNombre.get(comida.nombre.toLowerCase())
        if (!real || !real.active) return []
        return [{ ...comida, productId: real.id, precioDemo: Number(real.price), stock: real.stock }]
      })
    : COMIDAS_DEMO

  return {
    comidas,
    listo: productos !== null && tarifas !== null,
    error,
    envioCentavos: Math.round((tarifas?.costoEnvio ?? ENVIO_POR_DEFECTO) * 100),
  }
}
