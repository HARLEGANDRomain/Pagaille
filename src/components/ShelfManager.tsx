/* Organiser les étagères : créer, renommer, supprimer, changer l'ordre (y compris tout en haut / tout en bas).
   On travaille sur un brouillon, enregistré d'un coup. */
import { useState } from 'react'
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
  const move = (id: string, by: number) => setDraft(moveShelf(draft, id, by))

  async function save() {
    const clean = draft.map((d) => (isStatusShelf(d.id) ? { id: d.id, shown: d.shown !== false } : { id: d.id, name: (d.name ?? '').trim() || 'Sans nom', shown: d.shown !== false }))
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
      <ol className="shelf-order" aria-label="Ordre des étagères, de haut en bas">
        {draft.map((d, i) => {
          const custom = !isStatusShelf(d.id)
          return (
            <li key={d.id}>
              <span className="num muted small" aria-hidden="true">{i + 1}</span>
              {custom
                ? <input value={d.name ?? ''} onChange={(e) => rename(d.id, e.target.value)} aria-label={`Nom de l’étagère ${i + 1}`} maxLength={40} />
                : <span className="so-name">{labelOf(d)} <span className="muted small">· statut</span></span>}
              {custom && <span className="muted small num so-count">{count(d.id)} livre{count(d.id) > 1 ? 's' : ''}</span>}
              <span className="so-btns">
                <button type="button" className="icon-btn" onClick={() => move(d.id, -Infinity)} disabled={i === 0} aria-label={`Mettre « ${labelOf(d)} » tout en haut`} title="Tout en haut">⤒</button>
                <button type="button" className="icon-btn" onClick={() => move(d.id, -1)} disabled={i === 0} aria-label={`Monter « ${labelOf(d)} »`} title="Monter">↑</button>
                <button type="button" className="icon-btn" onClick={() => move(d.id, 1)} disabled={i === draft.length - 1} aria-label={`Descendre « ${labelOf(d)} »`} title="Descendre">↓</button>
                <button type="button" className="icon-btn" onClick={() => move(d.id, Infinity)} disabled={i === draft.length - 1} aria-label={`Mettre « ${labelOf(d)} » tout en bas`} title="Tout en bas">⤓</button>
                {custom && <button type="button" className="icon-btn danger" onClick={() => remove(d.id)} aria-label={`Supprimer l’étagère « ${labelOf(d)} »`} title="Supprimer l’étagère (les livres restent)">×</button>}
              </span>
            </li>
          )
        })}
      </ol>
      <p className="muted small">Supprimer une étagère ne retire aucun livre : ils restent sur leur étagère de statut. Les étagères de statut (En cours, Terminés…) ne se suppriment pas. Ce que voit ton cercle se règle dans ton profil.</p>
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        <button className="btn ghost" onClick={onClose}>Annuler</button>
      </div>
    </Modal>
  )
}
