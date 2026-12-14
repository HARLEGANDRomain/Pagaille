/* « Tes données » (profil) : télécharger une copie de ses données, supprimer son compte.
   Les deux passent par la fonction serveur « account » : la suppression demande la clé de service
   (compte, images du stockage), que l'appli n'a jamais. */
import { useState } from 'react'
import { supabase, explain } from '../lib/supabase'
import { DlgHead, Err, Modal } from '../lib/ui'
import { useStore } from '../lib/store'

export const DELETED_KEY = 'pagaille.deleted'

async function call<T>(body: Record<string, string>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('account', { body })
  if (error) {
    // L'erreur de la fonction porte son message dans la réponse.
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(detail?.error ?? error.message)
  }
  if (!data) throw new Error('Le serveur n’a pas répondu.')
  return data
}

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Ce qui reste sur l'appareil pour ce compte (repères, bureau, lectures hors ligne en attente). */
function forgetDevice(uid: string) {
  try {
    for (const k of Object.keys(localStorage)) if (k.includes(uid)) localStorage.removeItem(k)
  } catch { /* sans effet */ }
}

export default function MyData() {
  const st = useStore()
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')

  async function exportAll() {
    setBusy('export'); setError('')
    try { download(`pagaille-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`, await call({ action: 'export' })) }
    catch (e) { setError(explain(e)) }
    finally { setBusy(null) }
  }

  async function remove() {
    setBusy('delete'); setError('')
    try {
      await call<{ deleted: boolean }>({ action: 'delete', confirm: 'SUPPRIMER' })
      forgetDevice(st.uid)
      try { sessionStorage.setItem(DELETED_KEY, '1') } catch { /* sans effet */ }
      await supabase.auth.signOut({ scope: 'local' }) // le compte n'existe plus : on oublie juste la session ici
    } catch (e) { setError(explain(e)); setBusy(null) }
  }

  return (
    <section className="panel stack" style={{ maxWidth: 640, marginTop: 24 }} data-perch="zone:donnees">
      <h2>Tes données</h2>
      <p className="muted small">Une copie de tout ce que Pagaille garde sur toi : profil, livres, notes, lectures, signets, cercles, messages, adresses de tes photos. Fichier JSON, lisible par un éditeur de texte.</p>
      <div><button className="btn sm" disabled={!!busy} onClick={() => void exportAll()}>{busy === 'export' ? 'Préparation…' : 'Télécharger mes données'}</button></div>
      <hr className="rule" />
      <p className="muted small">Supprimer ton compte efface définitivement tes données, tes photos et tes messages. Ce n’est pas réversible.</p>
      <div><button className="btn sm danger" disabled={!!busy} onClick={() => { setAsking(true); setTyped(''); setError('') }}>Supprimer mon compte</button></div>
      {!asking && <Err>{error}</Err>}

      {asking && (
        <Modal title="Supprimer ton compte" onClose={() => { if (busy !== 'delete') setAsking(false) }}>
          <DlgHead title="Supprimer ton compte ?" onClose={() => { if (busy !== 'delete') setAsking(false) }} />
          <div className="stack">
            <p>Seront effacés <b>définitivement</b> : ta bibliothèque, tes notes, tes lectures, tes signets et tes objets, ta photo et tes couvertures, tes messages dans les cercles, tes lectures prévues.</p>
            {st.circles.length > 0 && (
              <p>Tu quittes {st.circles.length === 1 ? <>le cercle <b>{st.circles[0].name}</b></> : <>tes {st.circles.length} cercles</>}. S’il te reste des amis dedans, le cercle continue sans toi (le membre le plus ancien en prend la charge si c’était toi) ; un cercle où tu es seul est supprimé.</p>
            )}
            <p className="muted small">Pense à <button type="button" className="linklike" disabled={!!busy} onClick={() => void exportAll()}>télécharger tes données</button> avant, si tu veux les garder.</p>
            <label className="field">Pour confirmer, écris SUPPRIMER
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            </label>
            <Err>{error}</Err>
            <div className="row">
              <button className="btn danger" disabled={typed.trim().toUpperCase() !== 'SUPPRIMER' || !!busy} onClick={() => void remove()}>{busy === 'delete' ? 'Suppression…' : 'Supprimer définitivement'}</button>
              <button className="btn ghost" disabled={busy === 'delete'} onClick={() => setAsking(false)}>Annuler</button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
