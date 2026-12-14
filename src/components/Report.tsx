/* « Signaler » : un petit bouton qui ouvre une fenêtre (motif, précisions, déclaration de bonne foi).
   Conforme au mécanisme de notification du DSA (art. 16) : électronique, simple, avec accusé de réception. */
import { useState } from 'react'
import { explain } from '../lib/supabase'
import { REASONS, reportContent, type ReportKind } from '../lib/moderation'
import { DlgHead, Err, Modal } from '../lib/ui'

export default function ReportButton({ kind, target, what, className = 'btn ghost sm', label = 'Signaler', icon = false }:
  { kind: ReportKind; target: string; what: string; className?: string; label?: string; icon?: boolean }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [faith, setFaith] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const close = () => { if (!busy) { setOpen(false); setSent(false); setReason(''); setDetails(''); setFaith(false); setError('') } }

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!reason) return setError('Choisis un motif.')
    if (!faith) return setError('Coche la déclaration pour envoyer.')
    setBusy(true); setError('')
    try { await reportContent(kind, target, reason, details.trim()); setSent(true) }
    catch (err) { setError(explain(err)) }
    finally { setBusy(false) }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-label={icon ? `Signaler ${what}` : undefined} title={icon ? 'Signaler' : undefined}>
        {icon ? <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21V4h11l-1.5 4L16 12H5" /></svg> : label}
      </button>
      {open && (
        <Modal title="Signaler un contenu" onClose={close}>
          <DlgHead title={sent ? 'Signalement reçu' : 'Signaler un contenu'} sub={sent ? undefined : what} onClose={close} />
          {sent ? (
            <div className="stack">
              <p>Merci. L’éditeur de Pagaille va examiner {what}. Tu recevras un avis dans l’appli quand une décision sera prise.</p>
              <p className="muted small">La personne concernée ne sait pas qui l’a signalée.</p>
              <div><button className="btn primary" onClick={close}>Fermer</button></div>
            </div>
          ) : (
            <form className="stack" onSubmit={send} noValidate>
              <fieldset className="report-reasons">
                <legend className="small" style={{ fontWeight: 600 }}>Pourquoi ce contenu pose-t-il problème ?</legend>
                {REASONS.map((r) => (
                  <label key={r.key} className="consent small">
                    <input type="radio" name="reason" value={r.key} checked={reason === r.key} onChange={() => { setReason(r.key); setError('') }} />
                    <span>{r.label}</span>
                  </label>
                ))}
              </fieldset>
              <label className="field">Précisions (facultatif)
                <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={3} placeholder="Ce qui te gêne, le contexte…" />
              </label>
              <label className="consent small">
                <input type="checkbox" checked={faith} onChange={(e) => { setFaith(e.target.checked); setError('') }} />
                <span>Je déclare de bonne foi que les informations de ce signalement sont exactes et complètes.</span>
              </label>
              <Err>{error}</Err>
              <div className="row">
                <button className="btn primary" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer le signalement'}</button>
                <button type="button" className="btn ghost" onClick={close}>Annuler</button>
              </div>
              <p className="muted small">Ton signalement est examiné par une personne, pas par un automate. La personne concernée ne sait pas qui l’a signalée. Urgence ou danger immédiat : appelle le 17 ou le 112.</p>
            </form>
          )}
        </Modal>
      )}
    </>
  )
}
