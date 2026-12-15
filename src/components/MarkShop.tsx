/* Le rayon des marque-pages : on compose (forme, couleur, motif, détail) et on voit le résultat sur de vrais livres,
   du plus mince au plus gros. Rien n'est acheté ni changé avant d'avoir confirmé. */
import { useState } from 'react'
import { ITEMS, itemById, type Item } from '../lib/cosmetics'
import { MARK_SLOTS, markLook, type MarkLook, type MarkSlot } from '../lib/bookmarks'
import { explain } from '../lib/supabase'
import { useStore } from '../lib/store'
import { Spine, useToast } from '../lib/ui'
import type { UserBook } from '../types'
import { Bookmark, MarkCtx } from './Bookmark'

const LABELS: Record<MarkSlot, string> = { mpforme: 'Forme', mpcouleur: 'Couleur', mpmotif: 'Motif', mpdetail: 'Détail' }

const sample = (title: string, spine_color: string, spine_width: number) =>
  ({ id: `apercu-${spine_width}`, status: 'cours', spine_color, spine_width, work: { title, author: '' }, edition: null }) as unknown as UserBook
const SAMPLES: [UserBook, number, number][] = [
  [sample('Nouvelle', '#7A2333', 14), 30, 132],
  [sample('Petit roman', '#E6DCC3', 26), 10, 158],
  [sample('Roman', '#1F4D45', 42), 55, 146],
  [sample('Grande saga', '#1D3F6E', 80), 90, 166],
]

export default function MarkShop() {
  const st = useStore()
  const toast = useToast()
  const [draft, setDraft] = useState<Partial<MarkLook>>({})
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const worn = markLook(st.profile.equipped)
  const look: MarkLook = { ...worn, ...draft }
  const has = (it: Item) => it.price === 0 || st.owned.has(it.id)
  const changed = MARK_SLOTS.filter((s) => look[s] !== worn[s])
  const missing = changed.map((s) => itemById(look[s])!).filter((it) => !has(it))
  const total = missing.reduce((a, it) => a + it.price, 0)
  const lack = total - st.signets
  const reset = () => { setDraft({}); setConfirm(false) }

  async function apply() {
    setBusy(true)
    try {
      for (const it of missing) await st.buy(it.id)
      for (const s of changed) await st.equip(look[s])
      toast(missing.length ? `Nouveau marque-page, ${total} signets.` : 'Marque-page changé.')
      setDraft({})
    } catch (e) { toast(explain(e)) } finally { setBusy(false); setConfirm(false) } // ce qui est déjà acheté reste acquis, l'essai reste affiché
  }

  return (
    <div className="mark-shop">
      <div className="mark-try">
        <MarkCtx.Provider value={look}>
          <div className="mark-shelf" inert aria-hidden="true">
            {SAMPLES.map(([b, p, h]) => <Spine key={b.id} b={b} pct={p} h={h} perch={false} />)}
          </div>
        </MarkCtx.Provider>
        <div className="mark-foot" role="status">
          {!changed.length ? <p className="small muted">C’est ton marque-page actuel. Touche une option pour l’essayer.</p> : (
            <>
              <p className="small">
                {missing.length ? <><b>Essai.</b> À acheter : {missing.map((it) => `${it.name} (${it.price})`).join(', ')}.</> : <><b>Essai.</b> Tout est déjà à toi.</>}
              </p>
              <div className="row" style={{ gap: 6 }}>
                {confirm ? (
                  <>
                    <button className="btn primary sm" disabled={busy} onClick={() => void apply()}>Confirmer, {total} signets</button>
                    <button className="btn ghost sm" disabled={busy} onClick={() => setConfirm(false)}>Non</button>
                  </>
                ) : (
                  <>
                    <button className="btn primary sm" disabled={busy || lack > 0} onClick={() => (missing.length ? setConfirm(true) : void apply())}>
                      {!missing.length ? 'Utiliser' : lack > 0 ? `Encore ${lack}` : `Acheter et utiliser · ${total}`}
                    </button>
                    <button className="btn ghost sm" disabled={busy} onClick={reset}>Revenir au mien</button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="mark-opts">
        {MARK_SLOTS.map((s) => (
          <div key={s} role="group" aria-label={LABELS[s]}>
            <h3>{LABELS[s]}</h3>
            <div className="mark-grid">
              {ITEMS.filter((i) => i.slot === s).map((it) => (
                <button key={it.id} type="button" className="mark-opt" data-item={it.id} aria-pressed={look[s] === it.id} disabled={busy} title={it.blurb}
                  onClick={() => { setDraft((d) => ({ ...d, [s]: it.id })); setConfirm(false) }}>
                  <Bookmark look={{ ...look, [s]: it.id }} b={17} l={46} />
                  <b>{it.name}</b>
                  <span className="small muted num">{worn[s] === it.id ? 'Utilisé' : it.price === 0 ? 'Offert' : has(it) ? 'À toi' : <><span className="signet" aria-hidden="true" /> {it.price}</>}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
