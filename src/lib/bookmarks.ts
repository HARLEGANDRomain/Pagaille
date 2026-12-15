/* Le marque-page posé sur la tranche d'un livre en cours : ses mesures et son allure.
   Quatre réglages indépendants (forme, couleur, motif, détail), chacun avec une version gratuite. */
import { equippedItem, type Slot } from './cosmetics'

export const MARK_SLOTS = ['mpforme', 'mpcouleur', 'mpmotif', 'mpdetail'] as const
export type MarkSlot = (typeof MARK_SLOTS)[number]
/** L'article porté pour chaque réglage. */
export type MarkLook = Record<MarkSlot, string>

export const markLook = (eq: Partial<Record<Slot, string>> | undefined): MarkLook =>
  Object.fromEntries(MARK_SLOTS.map((s) => [s, equippedItem(eq, s).id])) as MarkLook

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

/** Ce qu'un détail ajoute sous le marque-page, en largeurs de marque-page. */
export const DETAIL_DROP: Record<string, number> = { 'mpdetail-perle': 1, 'mpdetail-etoile': 1.35, 'mpdetail-lune': 1.35, 'mpdetail-gland': 1.7 }

/** Mesures (px) d'après la tranche : tout est proportionnel, un livre mince a un marque-page mince,
    un gros livre un plus large, et il descend un peu plus à mesure que la lecture avance (10 à 25 % de la hauteur). */
export function markGeo(w: number, h: number, pct: number, detail?: string) {
  const b = clamp(Math.min(w * 0.24, h * 0.09), 4.5, 13)
  const rise = clamp(b * 0.75, 4, 10)
  const hang = Math.max(b * 1.3, h * (0.1 + 0.15 * clamp(pct, 0, 100) / 100))
  const right = w < 18 ? (w - b) / 2 : Math.max(3, w * 0.12) // très mince : centré (il n'y a pas de titre)
  // Le titre occupe le milieu de la tranche : s'il passe sous le marque-page, il commence plus bas.
  const covers = w >= 18 && w - right - b < w / 2 + 8
  const reserve = covers ? hang + b * (DETAIL_DROP[detail ?? ''] ?? 0) + 5 : 0
  return { b, rise, hang, right, reserve }
}
