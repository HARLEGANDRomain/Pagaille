/* Étagères de la bibliothèque : 4 étagères de statut (toujours là) + des étagères personnalisées
   (« SF », « Saga Game of Thrones »…) qui sont des étiquettes posées sur les livres.
   L'ordre, les noms et ce qui est montré au cercle vivent dans `profiles.shelf_layout`. */
import { spineColors } from './logic'
import type { ShelfDef, Status, UserBook } from '../types'

export const STATUS_SHELVES: { id: 'cours' | 'lire' | 'fini' | 'aside'; label: string; statuses: Status[] }[] = [
  { id: 'cours', label: 'En cours', statuses: ['cours'] },
  { id: 'lire', label: 'Pile à lire', statuses: ['lire'] },
  { id: 'fini', label: 'Terminés', statuses: ['fini'] },
  { id: 'aside', label: 'Laissés de côté', statuses: ['pause', 'abandon'] },
]
export const isStatusShelf = (id: string) => STATUS_SHELVES.some((s) => s.id === id)

/** Étagères proposées en un clic. « Favoris » est créée d'office. */
export const SUGGESTED = ['Favoris', 'À relire', 'Coups de cœur', 'Offerts', 'Prêtés', 'Pour les vacances', 'Science-fiction', 'Romans', 'Une saga']
export const FAVORIS: ShelfDef = { id: 'c-favoris', name: 'Favoris', shown: true }
export const MAX_CUSTOM = 30

/** La disposition complète, dans l'ordre : ce qui est enregistré, complété des étagères de statut manquantes. */
export function layoutOf(saved: ShelfDef[] | null | undefined): ShelfDef[] {
  const base: ShelfDef[] = saved?.length ? saved : [...STATUS_SHELVES.map((s) => ({ id: s.id, shown: true })), FAVORIS]
  const seen = new Set<string>()
  const out: ShelfDef[] = []
  for (const d of base) {
    if (!d?.id || seen.has(d.id)) continue
    if (!isStatusShelf(d.id) && !d.id.startsWith('c-')) continue
    seen.add(d.id)
    const order = Array.isArray(d.order) ? d.order.filter((x): x is string => typeof x === 'string').slice(0, MAX_ORDER) : null
    out.push({ id: d.id, name: isStatusShelf(d.id) ? undefined : (d.name ?? '').slice(0, 40) || 'Sans nom', shown: d.shown !== false, ...(order?.length ? { order } : {}) })
  }
  for (const s of STATUS_SHELVES) if (!seen.has(s.id)) out.push({ id: s.id, shown: true })
  return out
}

export const labelOf = (d: ShelfDef) => STATUS_SHELVES.find((s) => s.id === d.id)?.label ?? d.name ?? 'Sans nom'
export const shelfKeyOf = (s: Status) => (s === 'pause' || s === 'abandon' ? 'aside' : s)

/** Les livres d'une étagère. */
export function booksOn(d: ShelfDef, books: UserBook[]): UserBook[] {
  const st = STATUS_SHELVES.find((s) => s.id === d.id)
  return st ? books.filter((b) => st.statuses.includes(b.status)) : books.filter((b) => b.shelves?.includes(d.id))
}

/* ---------- ordre des livres sur une étagère ---------- */
export const MAX_ORDER = 500

/** Les livres dans l'ordre choisi pour l'étagère ; ceux qui n'y figurent pas suivent, dans l'ordre reçu. */
export function orderOn<T extends { id: string }>(d: ShelfDef, books: T[]): T[] {
  if (!d.order?.length) return books
  const pos = new Map(d.order.map((id, i) => [id, i]))
  return [...books].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9)) // tri stable : le reste garde son ordre
}

/** Pose le livre `id` à la place `index` (comptée sans lui) parmi les livres affichés de l'étagère, et renvoie la disposition à enregistrer.
    On n'enregistre que les livres présents sur l'étagère : la liste ne grossit pas avec les livres partis. */
export function placeIn(layout: ShelfDef[], shelfId: string, shownIds: string[], id: string, index: number): ShelfDef[] {
  const ids = shownIds.filter((x) => x !== id)
  ids.splice(Math.max(0, Math.min(ids.length, index)), 0, id)
  return layout.map((d) => (d.id === shelfId ? { ...d, order: ids.slice(0, MAX_ORDER) } : d))
}

/** Ce qu'un ami voit : les étagères montrées, et un livre seulement s'il est sur l'une d'elles. */
export function visibleLayout(saved: ShelfDef[] | null | undefined): ShelfDef[] {
  return layoutOf(saved).filter((d) => d.shown !== false)
}

/** Un nouvel identifiant d'étagère, lisible dans la base. */
export function newShelfId(name: string, taken: Set<string>): string {
  const slug = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'etagere'
  let id = `c-${slug}`
  for (let i = 2; taken.has(id); i++) id = `c-${slug}-${i}`
  return id
}

/** Déplace l'étagère `id` de `by` rangs (-Infinity : tout en haut, Infinity : tout en bas). */
export function moveShelf(list: ShelfDef[], id: string, by: number): ShelfDef[] {
  const i = list.findIndex((d) => d.id === id)
  if (i < 0) return list
  const j = Math.max(0, Math.min(list.length - 1, by === -Infinity ? 0 : by === Infinity ? list.length - 1 : i + by))
  const next = [...list]
  const [d] = next.splice(i, 1)
  next.splice(j, 0, d)
  return next
}

/* ---------- couleur des tranches ---------- */
const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
export const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s)

const DARK_INK = '#000000', LIGHT_INK = '#FFFFFF'
/** Encre lisible sur une couleur de fond libre : la plus contrastée des deux (WCAG). Noir et blanc purs :
    ce sont les seules encres qui gardent un contraste d'au moins 4,5 sur TOUTES les couleurs, gris moyen compris. */
export const inkFor = (bg: string) => (contrast(bg, DARK_INK) >= contrast(bg, LIGHT_INK) ? DARK_INK : LIGHT_INK)

/** Couleurs d'une tranche : celle choisie (avec une encre lisible), sinon celle tirée du titre. */
export function spineOf(b: Pick<UserBook, 'spine_color'> & { work: { title: string } }): [string, string] {
  return isHex(b.spine_color) ? [b.spine_color, inkFor(b.spine_color)] : spineColors(b.work.title)
}
