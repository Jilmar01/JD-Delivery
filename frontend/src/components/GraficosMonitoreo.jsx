import { useEffect, useRef, useState } from 'react'
import { COLORES_HTTP } from '../utils/coloresMonitoreo'

// Gráficos SVG del panel de Monitoreo (sin librerías).
// Paleta validada (CVD y contraste) con el validador de la guía de visualización:
//   niveles: info #257de0 · warn #f2a600 · error #dc3c3d · http #00b894
//   http:    2xx #0aac23  · 3xx #257de0  · 4xx #f18a59   · 5xx #dc3c3d
// WARN/2xx-4xx tienen poco contraste sobre blanco: por eso siempre llevan leyenda con valores.

const ETIQUETAS_HTTP = {
  '2xx': '2xx correctas',
  '3xx': '3xx sin cambios',
  '4xx': '4xx del cliente',
  '5xx': '5xx del servidor',
}

const numero = (valor) => new Intl.NumberFormat('es-EC').format(valor)
const hora = (ms) =>
  new Date(ms).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })

function maximoRedondo(valor) {
  if (valor <= 4) return 4
  const potencia = 10 ** Math.floor(Math.log10(valor))
  const paso = [1, 2, 2.5, 5, 10].find((p) => p * potencia >= valor) ?? 10
  return paso * potencia
}

// Rectángulo con las esquinas superiores redondeadas (extremo de dato), base recta.
function caminoBarra(x, y, ancho, alto, radio) {
  const r = Math.min(radio, ancho / 2, alto)
  return `M${x},${y + alto}V${y + r}Q${x},${y} ${x + r},${y}H${x + ancho - r}Q${x + ancho},${y} ${x + ancho},${y + r}V${y + alto}Z`
}

export function Leyenda({ series, totales, onAlternar, ocultas = [], formato = numero }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
      {series.map((s) => {
        const oculta = ocultas.includes(s.clave)
        const contenido = (
          <>
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ backgroundColor: oculta ? '#cbd5e1' : s.color }}
            />
            <span className={oculta ? 'line-through' : ''}>{s.etiqueta}</span>
            {totales && <span className="font-semibold tabular-nums text-slate-900">{formato(totales[s.clave] ?? 0)}</span>}
          </>
        )
        return (
          <li key={s.clave}>
            {onAlternar ? (
              <button
                type="button"
                onClick={() => onAlternar(s.clave)}
                aria-pressed={!oculta}
                className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-slate-100"
              >
                {contenido}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5">{contenido}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Cuánto subió o bajó una cifra frente al periodo anterior de la misma duración.
 * `mejorSiBaja`: para errores o tiempos, bajar es bueno (verde) y subir es malo (rojo).
 * Siempre lleva flecha y texto: el color nunca es la única señal.
 */
export function Variacion({ actual, anterior, formato = numero, mejorSiBaja = false, contra = 'el periodo anterior' }) {
  if (anterior == null || actual == null) return null
  const diferencia = Math.round((actual - anterior) * 100) / 100

  if (diferencia === 0) {
    return <p className="mt-1 text-xs text-slate-500">= Igual que {contra}</p>
  }

  const sube = diferencia > 0
  const bueno = sube !== mejorSiBaja
  const porcentaje = anterior > 0 ? `${sube ? '+' : ''}${Math.round((diferencia / anterior) * 100)} %` : null

  return (
    <p className={`mt-1 text-xs font-medium ${bueno ? 'text-emerald-700' : 'text-red-700'}`}>
      <span aria-hidden="true">{sube ? '▲' : '▼'}</span> {sube ? '+' : '−'}
      {formato(Math.abs(diferencia))}
      {porcentaje ? ` (${porcentaje})` : ''}
      <span className="font-normal text-slate-500"> vs {contra}{anterior === 0 ? ' (había 0)' : ''}</span>
    </p>
  )
}

/** Cifra clave de un gráfico: etiqueta, valor grande y, si hay, su variación. */
export function Cifra({ etiqueta, valor, detalle, children }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-slate-500">{etiqueta}</p>
      <p className="mt-0.5 truncate text-lg font-bold tabular-nums text-slate-950">{valor}</p>
      {detalle && <p className="text-xs text-slate-500">{detalle}</p>}
      {children}
    </div>
  )
}

/** Ancho real del contenedor, para dibujar el SVG a escala 1:1 (el texto no se encoge). */
function useAncho(inicial = 720) {
  const ref = useRef(null)
  const [ancho, setAncho] = useState(inicial)

  useEffect(() => {
    const elemento = ref.current
    if (!elemento || typeof ResizeObserver === 'undefined') return undefined
    const observador = new ResizeObserver(([entrada]) => {
      setAncho(Math.max(240, Math.round(entrada.contentRect.width)))
    })
    observador.observe(elemento)
    return () => observador.disconnect()
  }, [])

  return [ref, ancho]
}

/**
 * Barras (apiladas si hay varias series) a lo largo del tiempo, con tooltip por barra.
 * Por defecto los intervalos son de minutos; con etiqueta/tituloIntervalo sirve para días u horas.
 * El valor se escribe sobre las barras con datos si son pocas; si son muchas, solo sobre la más alta.
 */
export function BarrasEnElTiempo({
  buckets,
  series,
  intervaloMin,
  titulo,
  etiqueta = (b) => hora(b.t),
  tituloIntervalo = (b) => `${hora(b.t)} – ${hora(b.t + intervaloMin * 60000)}`,
  formatoValor = numero,
  alto = 220,
}) {
  const [activo, setActivo] = useState(null)
  const [contenedorRef, ancho] = useAncho()

  const totalDe = (b) => series.reduce((suma, s) => suma + (b[s.clave] || 0), 0)
  const totales = buckets.map(totalDe)
  const mayor = Math.max(0, ...totales)
  const maximo = maximoRedondo(mayor)

  const textoEje = formatoValor(maximo)
  const margen = { arriba: 22, derecha: 10, abajo: 26, izquierda: Math.max(30, textoEje.length * 7 + 12) }
  const anchoUtil = ancho - margen.izquierda - margen.derecha
  const altoUtil = alto - margen.arriba - margen.abajo

  const escala = altoUtil / maximo
  const espacio = anchoUtil / Math.max(buckets.length, 1)
  const anchoBarra = Math.max(2, Math.min(22, espacio * 0.65))
  const cadaEtiqueta = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(anchoUtil / 70))))
  const base = margen.arriba + altoUtil

  // Etiquetas de valor: todas las barras con datos si son pocas (≤ 8 y caben), si no solo la más alta
  const conDatos = totales.filter((t) => t > 0).length
  const etiquetarTodas = conDatos <= 8 && espacio >= textoEje.length * 6.5
  const indiceMayor = totales.lastIndexOf(mayor)
  const llevaValor = (i) => totales[i] > 0 && (etiquetarTodas || i === indiceMayor)

  const bucketActivo = activo === null ? null : buckets[activo]

  return (
    <div className="relative" ref={contenedorRef}>
      <svg
        width={ancho}
        height={alto}
        viewBox={`0 0 ${ancho} ${alto}`}
        className="block max-w-full"
        role="img"
        aria-label={`${titulo}: ${buckets.length} intervalos, máximo ${formatoValor(mayor)}`}
        onMouseLeave={() => setActivo(null)}
      >
        {[0, 0.5, 1].map((f) => {
          const y = base - f * altoUtil
          return (
            <g key={f}>
              <line x1={margen.izquierda} x2={ancho - margen.derecha} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={margen.izquierda - 6} y={y + 4} textAnchor="end" fontSize="11" fill="#64748b">
                {formatoValor(Math.round(maximo * f * 100) / 100)}
              </text>
            </g>
          )
        })}

        {buckets.map((b, i) => {
          const xCentro = margen.izquierda + espacio * i + espacio / 2
          const x = xCentro - anchoBarra / 2
          const visibles = series
            .map((s) => ({ ...s, valor: b[s.clave] || 0 }))
            .filter((s) => s.valor > 0)
          let acumulado = 0

          return (
            <g key={b.t}>
              {activo === i && (
                <rect x={xCentro - espacio / 2} y={margen.arriba} width={espacio} height={altoUtil} fill="#f1f5f9" />
              )}
              {visibles.map((s, j) => {
                const h = s.valor * escala
                const y = base - acumulado - h
                acumulado += h
                const ultimo = j === visibles.length - 1
                // 2px de separación entre segmentos apilados
                const altoVisible = Math.max(ultimo ? h : h - 2, 0.5)
                const yVisible = ultimo ? y : y + 2
                return ultimo ? (
                  <path key={s.clave} d={caminoBarra(x, yVisible, anchoBarra, altoVisible, 4)} fill={s.color} />
                ) : (
                  <rect key={s.clave} x={x} y={yVisible} width={anchoBarra} height={altoVisible} fill={s.color} />
                )
              })}
              {llevaValor(i) && (
                <text
                  x={Math.min(ancho - margen.derecha - 2, Math.max(margen.izquierda + 2, xCentro))}
                  y={base - totales[i] * escala - 6}
                  textAnchor={xCentro > ancho - 40 ? 'end' : xCentro < margen.izquierda + 30 ? 'start' : 'middle'}
                  fontSize="11"
                  fontWeight="600"
                  fill="#0f172a"
                >
                  {formatoValor(totales[i])}
                </text>
              )}
              {i % cadaEtiqueta === 0 && (
                <text x={xCentro} y={alto - 8} textAnchor="middle" fontSize="11" fill="#64748b">
                  {etiqueta(b, i)}
                </text>
              )}
              {/* zona de hover más grande que la barra */}
              <rect
                x={xCentro - espacio / 2}
                y={margen.arriba}
                width={espacio}
                height={altoUtil}
                fill="transparent"
                onMouseEnter={() => setActivo(i)}
              />
            </g>
          )
        })}
        <line x1={margen.izquierda} x2={ancho - margen.derecha} y1={base} y2={base} stroke="#94a3b8" strokeWidth="1" />
      </svg>

      {bucketActivo && (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
          style={{
            left: `${Math.min(85, Math.max(15, ((margen.izquierda + espacio * activo + espacio / 2) / ancho) * 100))}%`,
          }}
        >
          <p className="font-semibold text-slate-900">{tituloIntervalo(bucketActivo)}</p>
          {series.map((s) => (
            <p key={s.clave} className="mt-1 flex items-center justify-between gap-4 text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: s.color }} />
                {s.etiqueta}
              </span>
              <span className="font-semibold tabular-nums text-slate-900">{formatoValor(bucketActivo[s.clave] || 0)}</span>
            </p>
          ))}
          {series.length > 1 && (
            <p className="mt-1 flex justify-between gap-4 border-t border-slate-100 pt-1 text-slate-600">
              <span>Total</span>
              <span className="font-semibold tabular-nums text-slate-900">{formatoValor(totalDe(bucketActivo))}</span>
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** Barras horizontales de una sola serie, con el valor escrito al final de cada barra. */
export function BarrasHorizontales({ datos, color, sufijo = '', formato = numero }) {
  const maximo = Math.max(1, ...datos.map((d) => d.valor))
  return (
    <ul className="space-y-2.5">
      {datos.map((d) => (
        <li key={d.clave} className="grid grid-cols-[8.5rem_1fr_minmax(4.5rem,auto)] items-center gap-3 text-xs">
          <span className="min-w-0 text-slate-600" title={d.etiqueta}>
            <span className="block truncate">{d.etiqueta}</span>
            {d.detalle && <span className="block truncate text-[11px] text-slate-400">{d.detalle}</span>}
          </span>
          <span className="h-3 rounded-r bg-slate-100">
            <span
              className="block h-3 rounded-r"
              style={{ width: `${(d.valor / maximo) * 100}%`, minWidth: d.valor > 0 ? 3 : 0, backgroundColor: color }}
              title={`${d.etiqueta}: ${formato(d.valor)}${sufijo}`}
            />
          </span>
          <span className="text-right font-semibold tabular-nums text-slate-900">{formato(d.valor)}{sufijo}</span>
        </li>
      ))}
    </ul>
  )
}

/** Una barra 100 % segmentada por clase de respuesta HTTP + leyenda con cantidad y porcentaje. */
export function BarraHttp({ http }) {
  const clases = Object.keys(COLORES_HTTP)
  const total = clases.reduce((suma, c) => suma + (http[c] || 0), 0)

  if (total === 0) {
    return <p className="text-sm text-slate-500">Sin peticiones HTTP en este periodo.</p>
  }

  return (
    <div>
      <div className="flex h-4 gap-0.5 overflow-hidden rounded" role="img" aria-label="Peticiones HTTP por clase de respuesta">
        {clases.filter((c) => http[c] > 0).map((c) => (
          <span
            key={c}
            className="h-full"
            style={{ width: `${(http[c] / total) * 100}%`, minWidth: 3, backgroundColor: COLORES_HTTP[c] }}
            title={`${ETIQUETAS_HTTP[c]}: ${numero(http[c])}`}
          />
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 text-xs">
        {clases.map((c) => (
          <li key={c} className="flex items-start gap-2">
            <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: COLORES_HTTP[c] }} />
            <span className="text-slate-600">
              {ETIQUETAS_HTTP[c]}
              <span className="block font-semibold tabular-nums text-slate-900">
                {numero(http[c] || 0)} · {((100 * (http[c] || 0)) / total).toFixed(1)} %
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
