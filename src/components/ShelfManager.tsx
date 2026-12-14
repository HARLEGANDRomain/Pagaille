/* Organiser les étagères : créer, renommer, supprimer, changer l'ordre en glissant la poignée ⠿
   (souris, doigt ou stylet ; au clavier : flèches sur la poignée). On travaille sur un brouillon, enregistré d'un coup. */
import { useRef, useState } from 'react'
import { explain } from '../lib/supabase'
import { isStatusShelf, labelOf, layoutOf, MAX_CUSTOM, moveShelf, newShelfId, SUGGESTED } from '../lib/shelves'
import { DlgHead, Err, Modal, useToast } from '../lib/ui'
import { useStore } from '../lib/store'
import type { ShelfDef } from '../types'

export default function ShelfManager({ onClose }: { onClose: () => void }) {
  const st = useStore()
  const toast = useToast()
  const [draft, setDraft] = useState<ShelfDef[]>(() => layoutOf(st.profile.shelf_layout))
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const customs = draft.filter((d) => !isStatusShelf(d.id))
  const names = new Set(draft.map((d) => labelOf(d).toLowerCase()))
  const count = (id: string) => st.books.filter((b) => b.shelves?.includes(id)).length

  function add(n: string) {
    const v = n.trim().slice(0, 40)
    if (!v) return
    if (names.has(v.toLowerCase())) return setError(`L’étagère « ${v} » existe déjà.`)
    if (customs.length >= MAX_CUSTOM) return setError(`${MAX_CUSTOM} étagères personnalisées au plus.`)
    setError('')
    // Une nouvelle étagère arrive tout en haut : c'est là qu'on la cherche.
    setDraft([{ id: newShelfId(v, new Set(draft.map((d) => d.id))), name: v, shown: true }, ...draft])
    setName('')
  }
  const rename = (id: string, v: string) => setDraft(draft.map((d) => (d.id === id ? { ...d, name: v.slice(0, 40) } : d)))
  const remove = (id: string) => setDraft(draft.filter((d) => d.id !== id))

  // Glisser-déposer : la ligne suit le pointeur ; l'ordre change dès qu'on passe le milieu d'une voisine.
  const listRef = useRef<HTMLOListElement>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [said, setSaid] = useState('') // annonce pour les lecteurs d'écran
  const onGripDown = (e: React.PointerEvent, id: string) => {
    if (e.button) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragId(id)
  }
  const onGripMove = (e: React.PointerEvent) => {
    if (!dragId || !listRef.current) return
    const y = e.clientY
    const rows = [...listRef.current.querySelectorAll<HTMLElement>(':scope > li')]
    const others = rows.filter((r) => r.dataset.id !== dragId)
    const at = others.filter((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 < y }).length
    const order = others.map((r) => r.dataset.id!)
    order.splice(at, 0, dragId)
    setDraft((d) => {
      if (order.join() === d.map((x) => x.id).join()) return d
      return order.map((id) => d.find((x) => x.id === id)!).filter(Boolean)
    })
    // Près du bord du panneau, il défile pour atteindre une étagère lointaine.
    const box = listRef.current.closest('dialog')
    if (box) { const r = box.getBoundingClientRect(); if (y < r.top + 70) box.scrollBy(0, -10); else if (y > r.bottom - 70) box.scrollBy(0, 10) }
  }
  const onGripUp = () => {
    if (!dragId) return
    const i = draft.findIndex((d) => d.id === dragId)
    setSaid(`« ${labelOf(draft[i])} » en position ${i + 1} sur ${draft.length}.`)
    setDragId(null)
  }
  const onGripKey = (e: React.KeyboardEvent, id: string) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : e.key === 'Home' ? -Infinity : e.key === 'End' ? Infinity : 0
    if (!by) return
    e.preventDefault()
    const next = moveShelf(draft, id, by)
    setDraft(next)
    const i = next.findIndex((d) => d.id === id)
    setSaid(`« ${labelOf(next[i])} » en position ${i + 1} sur ${next.length}.`)
    // La poignée garde le focus après le déplacement de la ligne.
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`li[data-id="${id}"] .grip`)?.focus())
  }

  async function save() {
    const clean = draft.map((d) => ({ ...(isStatusShelf(d.id) ? { id: d.id, shown: d.shown !== false } : { id: d.id, name: (d.name ?? '').trim() || 'Sans nom', shown: d.shown !== false }), ...(d.order?.length ? { order: d.order } : {}) }))
    setBusy(true); setError('')
    try {
      await st.patchProfile({ shelf_layout: clean })
      // Étagères supprimées : on retire leur étiquette des livres (ils restent dans la bibliothèque).
      const gone = new Set(layoutOf(st.profile.shelf_layout).filter((d) => !isStatusShelf(d.id) && !clean.some((c) => c.id === d.id)).map((d) => d.id))
      if (gone.size) await Promise.all(st.books.filter((b) => b.shelves?.some((x) => gone.has(x))).map((b) => st.tagBook(b, (b.shelves ?? []).filter((x) => !gone.has(x)))))
      toast('Étagères enregistrées.')
      onClose()
    } catch (e) { setError(explain(e)) } finally { setBusy(false) }
  }

  const ideas = SUGGESTED.filter((s) => !names.has(s.toLowerCase()))

  return (
    <Modal drawer onClose={onClose} title="Organiser les étagères">
      <DlgHead title="Organiser les étagères" sub="Crée tes étagères (SF, une saga…), renomme-les et choisis leur ordre." onClose={onClose} />
      <form className="row" onSubmit={(e) => { e.preventDefault(); add(name) }} style={{ flexWrap: 'nowrap' }}>
        <input className="search" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Nom de la nouvelle étagère" aria-label="Nom de la nouvelle étagère" />
        <button className="btn primary sm" disabled={!name.trim()}>Créer</button>
      </form>
      {ideas.length > 0 && (
        <div className="row" style={{ gap: 6 }} role="group" aria-label="Étagères proposées">
          <span className="muted small">Idées :</span>
          {ideas.map((s) => <button key={s} type="button" className="chip sm" onClick={() => add(s)}>+ {s}</button>)}
        </div>
      )}
      <Err>{error}</Err>
      <p className="muted small">Glisse la poignée ⠿ pour changer l’ordre : la première étagère sera tout en haut de ta bibliothèque.</p>
      <ol ref={listRef} className={`shelf-order${dragId ? ' sorting' : ''}`} aria-label="Ordre des étagères, de haut en bas">
        {draft.map((d, i) => {
          const custom = !isStatusShelf(d.id)
          return (
            <li key={d.id} data-id={d.id} className={dragId === d.id ? 'dragging' : undefined}>
              <button type="button" className="grip" aria-label={`Déplacer « ${labelOf(d)} », position ${i + 1} sur ${draft.length}. Flèches haut et bas pour déplacer.`}
                onPointerDown={(e) => onGripDown(e, d.id)} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp} onKeyDown={(e) => onGripKey(e, d.id)}>⠿</button>
              {custom
                ? <input value={d.name ?? ''} onChange={(e) => rename(d.id, e.target.value)} aria-label={`Nom de l’étagère ${i + 1}`} maxLength={40} />
                : <span className="so-name">{labelOf(d)} <span className="muted small">· statut</span></span>}
              {custom && <span className="muted small num so-count">{count(d.id)} livre{count(d.id) > 1 ? 's' : ''}</span>}
              <span className="so-btns">
                {custom && <button type="button" className="icon-btn danger" onClick={() => remove(d.id)} aria-label={`Supprimer l’étagère « ${labelOf(d)} »`} title="Supprimer l’étagère (les livres restent)">×</button>}
              </span>
            </li>
          )
        })}
      </ol>
      <span className="sr-only" role="status" aria-live="polite">{said}</span>
      <p className="muted small">Supprimer une étagère ne retire aucun livre : ils restent sur leur étagère de statut. Les étagères de statut (En cours, Terminés…) ne se suppriment pas. Ce que voit ton cercle se règle dans ton profil.</p>
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        <button className="btn ghost" onClick={onClose}>Annuler</button>
      </div>
    </Modal>
  )
}
