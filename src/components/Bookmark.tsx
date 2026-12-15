/* Dessin du marque-page (SVG en vrais pixels : le contour suit la forme, les motifs gardent leurs proportions). */
import { createContext, useId, type CSSProperties, type ReactNode } from 'react'
import { itemById } from '../lib/cosmetics'
import { markLook, type MarkLook } from '../lib/bookmarks'

/** L'allure à dessiner : la tienne par défaut, celle d'un ami dans sa bibliothèque, l'essai dans la boutique. */
export const MarkCtx = createContext<MarkLook>(markLook(undefined))

const INK = '#161D3A', LIGHT = '#F6F1E4'

const star = (cx: number, cy: number, r: number) =>
  'M' + Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5 - Math.PI / 2, k = i % 2 ? r * 0.45 : r
    return `${(cx + k * Math.cos(a)).toFixed(2)} ${(cy + k * Math.sin(a)).toFixed(2)}`
  }).join('L') + 'Z'

/** Contour d'une forme, de largeur b et de longueur l. `foot` : où s'accroche le détail. */
function outline(shape: string, b: number, l: number): { d: string; foot: number } {
  switch (shape) {
    case 'mpforme-arrondi': return { d: `M0 0H${b}V${l - b / 2}A${b / 2} ${b / 2} 0 0 1 0 ${l - b / 2}Z`, foot: l }
    case 'mpforme-pointe': return { d: `M0 0H${b}V${l - b * 0.75}L${b / 2} ${l}L0 ${l - b * 0.75}Z`, foot: l }
    case 'mpforme-dentele': {
      const t = b / 3, y = l - b * 0.32
      return { d: `M0 0H${b}V${y}L${b - t / 2} ${l}L${b - t} ${y}L${b / 2} ${l}L${t} ${y}L${t / 2} ${l}L0 ${y}Z`, foot: l }
    }
    case 'mpforme-vague': {
      const n = Math.max(2, Math.round(l / (b * 0.8))), s = l / n, a = b * 0.3
      let d = `M${a / 2} 0H${b - a / 2}`
      for (let i = 0; i < n; i++) d += `q${i % 2 ? -a : a} ${s / 2} 0 ${s}`
      d += `H${a / 2}`
      for (let i = n - 1; i >= 0; i--) d += `q${i % 2 ? -a : a} ${-s / 2} 0 ${-s}`
      return { d: d + 'Z', foot: l }
    }
    case 'mpforme-plume': {
      const s = b * 0.6, m = b / 2
      return { d: `M${m - b * 0.1} 0H${m + b * 0.1}V${s}C${b * 1.12} ${s + b * 0.3} ${b * 1.08} ${l - b * 0.7} ${m} ${l}C${-b * 0.08} ${l - b * 0.7} ${-b * 0.12} ${s + b * 0.3} ${m - b * 0.1} ${s}Z`, foot: l }
    }
    default: return { d: `M0 0H${b}V${l}L${b / 2} ${l - b * 0.6}L0 ${l}Z`, foot: l - b * 0.6 }
  }
}

function pattern(id: string, b: number, l: number, ink: string): ReactNode {
  const rows = (step: number) => Array.from({ length: Math.ceil(l / step) + 2 }, (_, i) => i)
  switch (id) {
    case 'mpmotif-rayures': return <path d={rows(b * 0.8).map((i) => `M${-b * 0.2} ${i * b * 0.8}L${b * 1.2} ${(i - 0.9) * b * 0.8}`).join('')} stroke={ink} strokeWidth={b * 0.26} opacity=".5" />
    case 'mpmotif-pois': return <g fill={ink} opacity=".62">{rows(b * 0.42).map((i) => <circle key={i} cx={b * (i % 2 ? 0.73 : 0.27)} cy={b * (0.25 + i * 0.42)} r={b * 0.14} />)}</g>
    case 'mpmotif-damier': return <path d={rows(b / 2).map((i) => `M${i % 2 ? b / 2 : 0} ${(i * b) / 2}h${b / 2}v${b / 2}h${-b / 2}Z`).join('')} fill={ink} opacity=".45" />
    case 'mpmotif-chevrons': return <path d={rows(b * 0.62).map((i) => `M0 ${(i - 0.6) * b * 0.62}L${b / 2} ${(i + 0.1) * b * 0.62}L${b} ${(i - 0.6) * b * 0.62}`).join('')} fill="none" stroke={ink} strokeWidth={b * 0.2} opacity=".55" />
    case 'mpmotif-etoiles': return <path d={rows(b * 0.58).map((i) => star(b * (i % 2 ? 0.7 : 0.3), b * (0.35 + i * 0.58), b * 0.26)).join('')} fill={ink} opacity=".75" />
    default: return null
  }
}

function detail(id: string, b: number, y: number, sw: number): ReactNode {
  const x = b / 2, line = { stroke: INK, strokeWidth: sw, strokeLinejoin: 'round' as const }
  const thread = <path d={`M${x} ${y - sw}v${b * 0.35 + sw}`} stroke={INK} strokeWidth={sw} />
  const top = y + b * 0.3
  switch (id) {
    case 'mpdetail-perle': return <g>{thread}<circle cx={x} cy={top + b * 0.32} r={b * 0.32} fill="#FBF7EC" {...line} /></g>
    case 'mpdetail-etoile': return <g>{thread}<path d={star(x, top + b * 0.48, b * 0.54)} fill="#F2C14E" {...line} /></g>
    case 'mpdetail-lune': {
      const r = b * 0.48, c = top + r
      return <g>{thread}<path d={`M${x} ${c - r}A${r} ${r} 0 1 0 ${x + r} ${c}A${r * 0.75} ${r * 0.75} 0 0 1 ${x} ${c - r}Z`} fill="#F2C14E" {...line} /></g>
    }
    case 'mpdetail-gland': return (
      <g>{thread}
        <path d={`M${x - b * 0.2} ${top + b * 0.3}L${x - b * 0.4} ${top + b * 1.25}H${x + b * 0.4}L${x + b * 0.2} ${top + b * 0.3}Z`} fill="#C8384A" {...line} />
        <circle cx={x} cy={top + b * 0.2} r={b * 0.23} fill="#C8384A" {...line} />
      </g>
    )
    default: return null
  }
}

export function Bookmark({ look, b, l, className, style }: { look: MarkLook; b: number; l: number; className?: string; style?: CSSProperties }) {
  const id = 'mp' + useId().replace(/\W/g, '')
  const { d, foot } = outline(look.mpforme, b, l)
  const it = itemById(look.mpcouleur)
  const fill = it?.mark?.fill ?? 'var(--mk, var(--mark))' // couleur d'origine : celle du surligneur
  const dark = !!it?.mark?.dark
  const sw = Math.max(0.9, Math.min(1.5, b * 0.1))
  return (
    <svg className={className} style={style} width={b} height={l} viewBox={`0 0 ${b} ${l}`} overflow="visible" aria-hidden="true">
      <defs>
        <clipPath id={id}><path d={d} /></clipPath>
        {it?.mark?.to && <linearGradient id={id + 'g'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={fill} /><stop offset=".5" stopColor={it.mark.to} /><stop offset="1" stopColor={fill} /></linearGradient>}
      </defs>
      {detail(look.mpdetail, b, foot, sw)}
      <path d={d} style={{ fill: it?.mark?.to ? `url(#${id}g)` : fill }} />
      <g clipPath={`url(#${id})`}>{pattern(look.mpmotif, b, l, dark ? LIGHT : INK)}</g>
      {look.mpforme === 'mpforme-plume' && <path d={`M${b / 2} ${b * 0.3}V${l - b * 0.5}`} stroke={dark ? LIGHT : INK} strokeWidth={sw * 0.8} opacity=".7" />}
      <path d={d} fill="none" stroke={dark ? LIGHT : INK} strokeWidth={sw} strokeLinejoin="round" />
    </svg>
  )
}
