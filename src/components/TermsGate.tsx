/* Accord aux CGU et à la politique de confidentialité.
   - Nouveau compte : la case cochée à la connexion laisse un repère (sessionStorage) ; on enregistre l'accord sans rien demander.
   - Compte existant (ou nouvelle version des conditions) : une fenêtre demande l'accord avant de continuer.
   L'accord est gardé dans les métadonnées du compte : terms_version, terms_accepted_at, age_15. */
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, explain } from '../lib/supabase'
import { Err, Modal } from '../lib/ui'
import { LegalLinks, TERMS_VERSION } from '../views/Legal'

export const PENDING_KEY = 'pagaille.terms.pending'

const accept = () => supabase.auth.updateUser({ data: { terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString(), age_15: true } })

export default function TermsGate({ session }: { session: Session }) {
  const done = session.user.user_metadata?.terms_version === TERMS_VERSION
  const [pending] = useState(() => { try { return sessionStorage.getItem(PENDING_KEY) === TERMS_VERSION } catch { return false } })
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Accord donné à l'écran de connexion : on l'enregistre tout de suite.
  useEffect(() => {
    if (done || !pending) return
    void accept().then(({ error }) => {
      try { sessionStorage.removeItem(PENDING_KEY) } catch { /* sans effet */ }
      if (error) setError(explain(error))
    })
  }, [done, pending])

  if (done || (pending && !error)) return null

  async function go() {
    setBusy(true); setError('')
    const { error } = await accept()
    setBusy(false)
    if (error) setError(explain(error))
  }

  return (
    <Modal title="Conditions d’utilisation" onClose={() => { /* on ne ferme pas sans accord */ }}>
      <div className="stack" style={{ padding: 4 }}>
        <h2>Avant de continuer</h2>
        <p>Pagaille a maintenant des conditions d’utilisation et une politique de confidentialité. Elles expliquent ce que voient tes cercles, ce que deviennent tes données et comment les supprimer.</p>
        <LegalLinks />
        <label className="consent">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          <span>J’ai 15 ans ou plus, et j’accepte les conditions d’utilisation et la politique de confidentialité.</span>
        </label>
        <Err>{error}</Err>
        <div className="row">
          <button className="btn primary" disabled={!checked || busy} onClick={() => void go()}>{busy ? 'Un instant…' : 'Continuer'}</button>
          <button className="btn ghost" onClick={() => void supabase.auth.signOut()}>Se déconnecter</button>
        </div>
      </div>
    </Modal>
  )
}
