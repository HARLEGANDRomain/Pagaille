import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { explain } from '../lib/supabase'
import { norm, pct, plural, STATUS_LABEL, totalOf } from '../lib/logic'
import { genresOf, GENRES, short } from '../lib/genres'
import { booksOn, isStatusShelf, labelOf, layoutOf, orderOn, placeIn, spineOf, STATUS_SHELVES } from '../lib/shelves'
import { Bar, Pill, Spine, spineWidth, useToast } from '../lib/ui'
import { useStore } from '../lib/store'
import ShelfManager from '../components/ShelfManager'
import type { ShelfDef, Status, UserBook } from '../types'

const SORTERS: Record<string, (a: UserBook, b: UserBook) => number> = {
  manuel: (a, b) => b.added_at.localeCompare(a.added_at), // ton ordre : l'ordre enregistré par étagère, les autres livres par ajout récent
  recent: (a, b) => b.added_at.localeCompare(a.added_at),
  titre: (a, b) => a.work.title.localeCompare(b.work.title, 'fr'),
  auteur: (a, b) => a.work.author.split(' ').pop()!.localeCompare(b.work.author.split(' ').pop()!, 'fr'),
  avance: (a, b) => pct(b) - pct(a),
  note: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
  couleur: (a, b) => hue(spineOf(a)[0]) - hue(spineOf(b)[0]),
  genre: (a, b) => genresOf(a)[0].localeCompare(genresOf(b)[0], 'fr') || a.work.title.localeCompare(b.work.title, 'fr'),
}

/** Teinte (0–360, gris à la fin) : trier par couleur range aussi les couleurs choisies à la main. */
function hue(hex: string) {
  const n = parseInt(hex.slice(1), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  if (d < 0.08) return 400 + mx * 100
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

const GAP = 3, PAD = 24, MORE_W = 74, MAX_ROWS = 2

/** Répartit les tranches en rangées qui tiennent dans la largeur (mesurée), comme les planches d'une vraie bibliothèque. */
export function splitRows(widths: number[], avail: number, firstReserve = 0): number[][] {
  const rows: number[][] = [[]]
  let used = firstReserve
  widths.forEach((w, i) => {
    const row = rows[rows.length - 1]
    if (row.length && used + w > avail) { rows.push([i]); used = w + GAP }
    else { row.push(i); used += w + GAP }
  })
  return rows
}

/* Une étagère : autant de planches que nécessaire. Au-delà de deux planches, la suite se replie
   en une petite pile « +N » au bout de la dernière planche ; un clic la déplie. */
export function Shelf({ k, books, empty, readOnly = false, onSpine }: { k: string; books: UserBook[]; empty: string; readOnly?: boolean; onSpine?: (b: UserBook) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const [open, setOpen] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const avail = Math.max(120, w - PAD)
  const rows = w ? splitRows(books.map(spineWidth), avail) : [books.map((_, i) => i)]
  let shown = !books.length ? [] : open ? rows : rows.slice(0, MAX_ROWS)
  let hidden: number[] = []
  if (!open && rows.length > MAX_ROWS) {
    // Place pour la pile « +N » au bout de la dernière planche visible.
    const last = [...shown[MAX_ROWS - 1]]
    const width = (ids: number[]) => ids.reduce((a, i) => a + spineWidth(books[i]) + GAP, 0)
    while (last.length > 1 && width(last) + MORE_W > avail) hidden.unshift(last.pop()!)
    shown = [...shown.slice(0, MAX_ROWS - 1), last]
    hidden = [...hidden, ...rows.slice(MAX_ROWS).flat()]
  }
  // Classe CSS : les étagères de statut gardent la leur (le livre penché de « aside ») ; les autres sont « custom ».
  const cls = `shelf ${isStatusShelf(k) ? k : 'custom'}`
  const drop = readOnly ? undefined : k
  const perch = (r: number) => (readOnly ? undefined : `etagere:${k}:${r}`)
  return (
    <div ref={ref} className="shelf-stack">
      {!books.length && <div className={cls} data-drop={drop} data-perch={perch(0)} data-perch-floor=""><p className="empty small">{empty}</p></div>}
      {shown.map((row, r) => (
        <div key={r} className={cls} data-drop={drop} data-perch={perch(r)} data-perch-floor="">
          {row.map((i) => <Spine key={books[i].id} b={books[i]} pct={pct(books[i])} perch={!readOnly} onClick={onSpine ? () => onSpine(books[i]) : undefined} />)}
          {r === shown.length - 1 && hidden.length > 0 && (
            <button type="button" className="more-pile" onClick={() => setOpen(true)} aria-label={`Afficher les ${hidden.length} autres livres`}>
              {hidden.slice(0, 5).map((i) => { const [c] = spineOf(books[i]); return <i key={i} style={{ background: c }} /> })}
              <b>+{hidden.length}</b>
            </button>
          )}
        </div>
      ))}
      {open && rows.length > MAX_ROWS && <button type="button" className="btn ghost sm" onClick={() => setOpen(false)} style={{ marginTop: 8 }}>Replier l’étagère</button>}
    </div>
  )
}

export default function Library({ onAdd, onOpen }: { onAdd: () => void; onOpen: (id: string) => void }) {
  const st = useStore()
  const toast = useToast()
  const [filter, setFilter] = useState<'tous' | Status>('tous')
  const [sort, setSortState] = useState(() => { try { return localStorage.getItem('pagaille.libsort') || 'manuel' } catch { return 'manuel' } })
  const setSort = (v: string) => { setSortState(v); try { localStorage.setItem('pagaille.libsort', v) } catch { /* sans effet */ } }
  const sortRef = useRef(sort)
  sortRef.current = sort
  const setSortRef = useRef(setSort)
  setSortRef.current = setSort
  // Ids affichés par étagère, dans l'ordre (y compris ceux repliés dans la pile « +N ») : sert à placer un livre lâché.
  const shownIds = useRef<Record<string, string[]>>({})
  const [view, setView] = useState<'tranches' | 'liste'>('tranches')
  const [q, setQ] = useState('')
  const [genre, setGenre] = useState('')
  const [organize, setOrganize] = useState(false)
  const layout = useMemo(() => layoutOf(st.profile.shelf_layout), [st.profile.shelf_layout])
  const rootRef = useRef<HTMLDivElement>(null)
  const stRef = useRef(st)
  stRef.current = st
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const openRef = useRef(onOpen)
  openRef.current = onOpen

  const list = useMemo(
    () => st.books
      .filter((b) => !q || norm(b.work.title + b.work.author).includes(norm(q)))
      .filter((b) => !genre || genresOf(b).includes(genre))
      .sort(SORTERS[sort]),
    [st.books, q, sort, genre],
  )
  // Seuls les genres présents dans la bibliothèque sont proposés au filtre, dans l'ordre des familles.
  const presentGenres = useMemo(() => { const set = new Set(st.books.flatMap(genresOf)); return GENRES.filter((g) => set.has(g)) }, [st.books])
  const count = (s: Status) => st.books.filter((b) => b.status === s).length
  const aside = count('pause') + count('abandon')
  const fin = count('fini')

  // Glisser-déposer au pointeur (souris, doigt, stylet) : on clone la tranche, on la suit, on la dépose sur une étagère.
  // Le clavier n'est pas oublié : ouvrir un livre permet de changer son statut.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    type Drag = { el: HTMLElement; id: string; x: number; y: number; on: boolean; touch: boolean; timer?: number; ghost?: HTMLElement; target?: HTMLElement | null; pid: number }
    let drag: Drag | null = null
    let blockClick = false
    let raf = 0
    let last = { x: 0, y: 0 }
    const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

    // Survol : quelle étagère est sous le doigt (recalculé aussi quand la page défile toute seule).
    const hover = () => {
      if (!drag?.on) return
      const t = document.elementFromPoint(last.x, last.y)?.closest<HTMLElement>('.shelf[data-drop]') ?? null
      root.querySelectorAll('.shelf.over').forEach((s) => { if (s !== t) s.classList.remove('over') })
      t?.classList.add('over')
      drag.target = t
      // Repère de dépose : un trait avant la tranche visée (ou après la dernière de la planche).
      root.querySelectorAll('.ins-before,.ins-after').forEach((x) => x.classList.remove('ins-before', 'ins-after'))
      if (t) {
        const sp = [...t.querySelectorAll<HTMLElement>('.spine[data-id]')].filter((el) => el.dataset.id !== drag!.id)
        const before = sp.find((el) => { const r = el.getBoundingClientRect(); return last.x < r.left + r.width / 2 })
        if (before) before.classList.add('ins-before'); else sp.at(-1)?.classList.add('ins-after')
      }
    }
    // Près du haut ou du bas de l'écran, la page défile pour atteindre une étagère lointaine
    // (sur téléphone, les étagères sont empilées et la barre de navigation masque le bas).
    const autoScroll = () => {
      raf = 0
      if (!drag?.on) return
      const zone = 130, bottomZone = window.innerWidth <= 860 ? 190 : zone
      let v = 0
      if (last.y < zone) v = -((zone - last.y) / zone) * 20
      else if (last.y > window.innerHeight - bottomZone) v = ((last.y - (window.innerHeight - bottomZone)) / bottomZone) * 20
      if (v) { window.scrollBy(0, v); hover() }
      raf = requestAnimationFrame(autoScroll)
    }

    const end = () => {
      if (!drag) return
      clearTimeout(drag.timer)
      cancelAnimationFrame(raf); raf = 0
      drag.ghost?.remove()
      drag.el.classList.remove('lifting')
      document.body.classList.remove('dragging')
      root.querySelectorAll('.shelf.over').forEach((s) => s.classList.remove('over'))
      root.querySelectorAll('.ins-before,.ins-after').forEach((x) => x.classList.remove('ins-before', 'ins-after'))
      drag = null
    }
    // Soulève la tranche : on la clone, le clone suit le doigt ou la souris.
    const lift = (d: Drag) => {
      d.on = true
      const r = d.el.getBoundingClientRect()
      const g = d.el.cloneNode(true) as HTMLElement
      g.classList.add('ghost')
      g.style.left = r.left + 'px'; g.style.top = r.top + 'px'
      document.body.append(g)
      d.ghost = g
      d.el.classList.add('lifting')
      document.body.classList.add('dragging')
      navigator.vibrate?.(12)
      last = { x: d.x, y: d.y }
      if (!raf) raf = requestAnimationFrame(autoScroll)
    }
    const down = (e: PointerEvent) => {
      const sp = (e.target as HTMLElement).closest<HTMLElement>('.shelf[data-drop] .spine')
      if (!sp || e.button) return
      const d: Drag = { el: sp, id: sp.dataset.id!, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType === 'touch', pid: e.pointerId }
      // Au doigt, un appui long soulève le livre : un simple glissement fait défiler la page.
      if (d.touch) d.timer = window.setTimeout(() => { if (drag === d) lift(d) }, 320)
      drag = d
    }
    const move = (e: PointerEvent) => {
      if (!drag) return
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y
      if (!drag.on) {
        if (Math.hypot(dx, dy) < 7) return
        if (drag.touch) { end(); return } // le doigt a bougé avant la fin de l'appui long : c'est un défilement
        lift(drag)
      }
      e.preventDefault()
      drag.ghost!.style.transform = `translate(${dx}px,${dy}px) rotate(${clamp(dx / 18, -9, 9)}deg)`
      last = { x: e.clientX, y: e.clientY }
      hover()
    }
    // Une fois le livre soulevé au doigt, la page ne doit plus défiler.
    const touchMove = (e: TouchEvent) => { if (drag?.on && e.cancelable) e.preventDefault() }
    const up = () => {
      if (!drag) return
      const d = drag, was = d.on
      end()
      if (!was) return
      blockClick = true
      setTimeout(() => { blockClick = false }, 80)
      const drop = d.target?.dataset.drop
      const from = d.el.closest<HTMLElement>('.shelf[data-drop]')?.dataset.drop
      if (!drop || !d.target) return
      const index = dropIndex(d.target, drop, d.id, last.x)
      if (drop !== from) void relocate(d.id, drop, from)
      void reorder(d.id, drop, index, drop === from)
    }
    /** Place visée sur l'étagère, comptée sans le livre déplacé : avant la première tranche (de la planche visée) dont le milieu
        est à droite du pointeur ; sinon juste après la dernière tranche de cette planche. */
    function dropIndex(row: HTMLElement, shelf: string, id: string, x: number): number {
      const ids = (shownIds.current[shelf] ?? []).filter((v) => v !== id)
      // Plusieurs planches : celle sous le pointeur est `row` ; on prend ses tranches (sans le livre soulevé).
      const spines = [...row.querySelectorAll<HTMLElement>('.spine[data-id]')].filter((el) => el.dataset.id !== id)
      if (!spines.length) return ids.length
      const before = spines.find((el) => { const r = el.getBoundingClientRect(); return x < r.left + r.width / 2 })
      if (before) { const i = ids.indexOf(before.dataset.id!); return i < 0 ? ids.length : i }
      const i = ids.indexOf(spines[spines.length - 1].dataset.id!)
      return i < 0 ? ids.length : i + 1
    }
    async function reorder(id: string, shelf: string, index: number, same: boolean) {
      const cur = stRef.current
      const ids = shownIds.current[shelf] ?? []
      if (same && ids.indexOf(id) === index) return // lâché à sa place
      const next = placeIn(layoutRef.current, shelf, ids, id, index)
      if (sortRef.current !== 'manuel') {
        setSortRef.current('manuel')
        if (same) toast('Tri passé sur « Ton ordre » pour garder ta disposition.')
      }
      try { await cur.patchProfile({ shelf_layout: next }) }
      catch (e) { toast(explain(e)) }
    }
    const click = (e: MouseEvent) => {
      if (blockClick) { e.stopPropagation(); e.preventDefault(); blockClick = false; return }
      const sp = (e.target as HTMLElement).closest<HTMLElement>('.spine')
      if (sp?.dataset.id) openRef.current(sp.dataset.id)
    }
    async function relocate(id: string, drop: string, from?: string) {
      const cur = stRef.current
      const b = cur.books.find((x) => x.id === id)
      if (!b) return
      if (drop.startsWith('c-')) {
        // Étagère personnalisée : on pose l'étiquette (et on retire celle de l'étagère d'où vient le livre, si c'en est une).
        const before = b.shelves ?? []
        const next = [...new Set([...before.filter((x) => x !== from || !from?.startsWith('c-')), drop])]
        const name = labelOf(layoutRef.current.find((x) => x.id === drop) ?? { id: drop })
        try {
          await cur.tagBook(b, next)
          toast(`« ${b.work.title} » rangé dans « ${name} ».`, () => void cur.tagBook({ ...b, shelves: next }, before).catch((e) => toast(explain(e))))
        } catch (e) { toast(explain(e)) }
        return
      }
      const target: Status = drop === 'aside' ? (b.status === 'pause' || b.status === 'abandon' ? b.status : 'pause') : (drop as Status)
      if (target === b.status) return
      try {
        const r = await cur.move(b, target)
        toast(`« ${b.work.title} » : ${STATUS_LABEL[target].toLowerCase()}.`, () => void r.undo().catch((e) => toast(explain(e))))
        if (r.passed) toast(`Ta pile dépasse ${r.passed[1]}.`)
      } catch (e) { toast(explain(e)) }
    }

    root.addEventListener('pointerdown', down)
    document.addEventListener('pointermove', move, { passive: false })
    document.addEventListener('touchmove', touchMove, { passive: false })
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', end)
    root.addEventListener('click', click, true)
    return () => {
      end()
      root.removeEventListener('pointerdown', down)
      document.removeEventListener('pointermove', move)
      document.removeEventListener('touchmove', touchMove)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('pointercancel', end)
      root.removeEventListener('click', click, true)
    }
  }, [toast])

  // Avec un filtre de statut : son étagère de statut, et les étagères personnalisées qui ont des livres de ce statut.
  const shelvesShown = layout.filter((d) => {
    if (filter === 'tous') return true
    const s = STATUS_SHELVES.find((x) => x.id === d.id)
    return s ? s.statuses.includes(filter) : booksOn(d, list).some((b) => b.status === filter)
  })
  const nameOf = (id: string) => layout.find((d) => d.id === id)

  return (
    <div ref={rootRef}>
      <div className="head">
        <div>
          <h1>Ta bibliothèque</h1>
          <p className="muted" style={{ marginTop: 8 }}>{plural(st.books.length, 'livre')}, dont {fin} terminé{fin > 1 ? 's' : ''} et {aside} laissé{aside > 1 ? 's' : ''} de côté. Tout compte.</p>
        </div>
        <button className="btn primary" onClick={onAdd}>Ajouter un livre</button>
      </div>

      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <div className="row" role="group" aria-label="Filtrer par statut">
          {([['tous', 'Tous'], ...Object.entries(STATUS_LABEL)] as [string, string][]).map(([k, l]) => (
            <button key={k} className="chip" aria-pressed={filter === k} onClick={() => setFilter(k as 'tous' | Status)}>{l}</button>
          ))}
        </div>
        <div className="row">
          <input className="search" type="search" placeholder="Chercher un titre, un auteur" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher dans la bibliothèque" style={{ width: 220 }} />
          {presentGenres.length > 1 && (
            <select className="search" value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Filtrer par genre" style={{ width: 'auto' }}>
              <option value="">Tous les genres</option>
              {presentGenres.map((g) => <option key={g} value={g}>{short(g)}</option>)}
            </select>
          )}
          <select className="search" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Trier" style={{ width: 'auto' }}>
            {[['manuel', 'Ton ordre'], ['recent', 'Ajout récent'], ['titre', 'Titre'], ['auteur', 'Auteur'], ['genre', 'Genre'], ['avance', 'Avancement'], ['note', 'Note'], ['couleur', 'Couleur']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="chip" aria-pressed={view === 'liste'} onClick={() => setView(view === 'liste' ? 'tranches' : 'liste')}>Vue liste</button>
          <button className="btn sm" onClick={() => setOrganize(true)}>Organiser les étagères</button>
        </div>
      </div>

      {!st.books.length ? (
        <div className="panel stack" style={{ marginTop: 24 }} data-perch="zone:bibliotheque-vide">
          <h2>Ta bibliothèque est vide</h2>
          <p className="muted">Commence par les livres que tu as déjà ouverts, même pas finis. Ils ont leur étagère.</p>
          <div className="row"><button className="btn primary" onClick={onAdd}>Ajouter un livre</button></div>
        </div>
      ) : view === 'liste' ? (
        <div className="list">
          {list.filter((b) => filter === 'tous' || b.status === filter).map((b) => (
            <button key={b.id} onClick={() => onOpen(b.id)}>
              <span><b className="bk">{b.work.title}</b><br /><span className="muted small">{b.work.author}</span></span>
              <span className="hide-s muted small">{[...(b.shelves ?? []).map(nameOf).filter((d): d is ShelfDef => !!d).map(labelOf), ...genresOf(b).map(short)].join(', ')}{totalOf(b) ? `, ${totalOf(b)} p.` : ''}</span>
              <span><Pill status={b.status} /></span>
              <span className="hide-s">{totalOf(b) && b.status !== 'lire' ? <Bar v={b.page} g={totalOf(b)} /> : null}</span>
              <span className="hide-s stars" aria-label={`${b.rating ?? 0} sur 5`}>{b.rating ? '★'.repeat(b.rating) : ''}</span>
            </button>
          ))}
          {!list.length && <p className="empty">Aucun livre ici.</p>}
        </div>
      ) : (
        <>
          <p className="muted small" style={{ marginTop: 12 }}>Glisse un livre d’une étagère à l’autre pour changer son statut, ou sur une de tes étagères (Favoris, SF…) pour l’y ranger : il garde aussi son statut. Il se pose là où tu le lâches, et tu peux aussi réordonner une même étagère.</p>
          <div className="shelves">
            {shelvesShown.map((d) => {
              const on = booksOn(d, list).filter((b) => filter === 'tous' || b.status === filter)
              const bs = sort === 'manuel' ? orderOn(d, on) : on
              shownIds.current[d.id] = bs.map((b) => b.id)
              const custom = !isStatusShelf(d.id)
              return (
                <div key={d.id}>
                  <div className="shelf-label">
                    <h3>{labelOf(d)} <span className="muted num" style={{ fontWeight: 400 }}>{bs.length}</span>{custom && <span className="shelf-tag">étagère perso</span>}</h3>
                    {d.id === 'aside' && <span className="muted small">Ils comptent aussi. Un livre abandonné, c’est de la place pour le suivant.</span>}
                  </div>
                  <Shelf k={d.id} books={bs}
                    empty={q || genre ? 'Rien ne correspond à ta recherche.' : d.id === 'cours' ? 'Rien en cours. Glisse ici un livre de ta pile.' : custom ? 'Glisse ici un livre pour le ranger sur cette étagère.' : 'Dépose un livre ici.'} />
                </div>
              )
            })}
          </div>
        </>
      )}
      {organize && <ShelfManager onClose={() => setOrganize(false)} />}
    </div>
  )
}
