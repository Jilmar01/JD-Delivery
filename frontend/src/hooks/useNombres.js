import { useEffect, useState } from 'react'
import { obtenerNombres } from '../services/usuariosService'

/**
 * Devuelve { [id]: nombre } para los ids indicados y lo completa en cuanto llegan.
 * Uso: const nombres = useNombres([pedido.cliente], token); nombres[pedido.cliente] ?? `#${id}`
 */
export function useNombres(ids, token) {
  const [nombres, setNombres] = useState({})
  const clave = [...new Set(ids.filter((id) => id != null && id !== '').map(String))].sort().join(',')

  useEffect(() => {
    if (!clave || !token) return undefined

    let cancelado = false
    obtenerNombres(clave.split(','), token).then((resultado) => {
      if (!cancelado && Object.keys(resultado).length > 0) {
        setNombres((anteriores) => ({ ...anteriores, ...resultado }))
      }
    })

    return () => {
      cancelado = true
    }
  }, [clave, token])

  return nombres
}
