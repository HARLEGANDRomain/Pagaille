/* Modération (#moderation), réservée à l'éditeur. Chaque signalement : ce qui a été signalé (copie au moment du
   signalement et état actuel), par qui, contre qui, pourquoi. Décision : retirer ou garder, avec un motif écrit
   (envoyé à l'auteur et au signaleur), et suspension possible du compte. */
import { useCallback, useEffect, useState } from 'react'
import { explain } from '../lib/supabase'
import { modDecide, modList, reasonLabel, type ModList, type ModReport } from '../lib/moderation'
import { Err, useToast } from '../lib/ui'

const KIND: Record<string, string> = { message: 'Message', profile: 'Profil', circle: 'Nom de cercle', plan: 'Lecture prévue' }
const when = (s: string) => new Date(s).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function Shown({ r }: { r: ModReport }) {
  const s = r.snapshot
  if (r.kind === 'message') return <><blockquote>{s.body}</blockquote><span className="muted small">Cercle « {s.circle} »</span></>
  if (r.kind === 'plan') return <><blockquote>{s.note || '(sans mot)'}</blockquote><span className="muted small">Cercle « {s.circle} »</span></>
  if (r.kind === 'circle') return <blockquote>{s.name}</blockquote>
  return (
    <div className="row">
      {s.avatar_url && <img src={s.avatar_url} alt="Photo signalée" width={64} height={64} style={{ borderRadius: '50%', objectFit: 'cover' }} />}
      <blockquote>{s.display_name}</blockquote>
    </div>
  )
}

function Decide({ r, data, onDone }: { r: ModReport; data: ModList; onDone: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [suspend, setSuspend] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const author = r.target_user ? data.people[r.target_user] : null
  const reporter = r.reporter_id ? data.people[r.reporter_id] : null
  const gone = r.current == null

  async function go(decision: 'remove' | 'keep') {
    if (reason.trim().length < 5) return setError('Écris le motif : il est envoyé à l’auteur et à la personne qui a signalé.')
    setBusy(true); setError('')
    try {
      const res = await modDecide(r.id, decision, reason.trim(), decision === 'remove' && suspend)
      toast(decision === 'remove' ? `Contenu retiré${res.suspended ? ', compte suspendu' : ''}. Avis envoyés.` : 'Contenu conservé. Avis envoyé.')
      // Un compte suspendu ne peut plus ouvrir l'appli : l'exposé des motifs part aussi par e-mail.
      if (res.mail?.to) location.href = `mailto:${res.mail.to}?subject=${encodeURIComponent(res.mail.subject)}&body=${encodeURIComponent(res.mail.body)}`
      onDone()
    } catch (e) { setError(explain(e)); setBusy(false) }
  }

  return (
    <article className="panel stack mod-report">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <b>{KIND[r.kind]} · {reasonLabel(r.reason)}</b>
        <span className="muted small">{when(r.created_at)}</span>
      </div>
      <Shown r={r} />
      {gone ? <p className="small"><b>Déjà supprimé</b> (par son auteur, ou avec son compte).</p>
        : r.current !== (r.kind === 'message' ? r.snapshot.body : r.kind === 'plan' ? r.snapshot.note : r.kind === 'circle' ? r.snapshot.name : r.current)
          ? <p className="small">Aujourd’hui : « {r.current} »</p> : null}
      {r.details && <p className="small"><span className="muted">Précisions :</span> {r.details}</p>}
      <p className="muted small">
        Auteur : {author?.name ?? '—'}{author?.email ? ` (${author.email})` : ''}{author?.banned ? ' · suspendu' : ''}
        {' · '}Signalé par : {reporter?.name ?? 'compte supprimé'}
      </p>
      <label className="field">Motif de la décision (envoyé aux deux personnes)
        <textarea rows={2} maxLength={1000} value={reason} onChange={(e) => { setReason(e.target.value); setError('') }}
          placeholder="Ex. : insulte directe envers un membre. / Désaccord d’opinion, pas d’insulte." />
      </label>
      {r.target_user && (
        <label className="consent small">
          <input type="checkbox" checked={suspend} onChange={(e) => setSuspend(e.target.checked)} />
          <span>Suspendre aussi le compte de l’auteur (manquement grave ou répété). Un e-mail s’ouvrira pour lui envoyer les motifs.</span>
        </label>
      )}
      <Err>{error}</Err>
      <div className="row">
        <button className="btn danger" disabled={busy} onClick={() => void go('remove')}>{gone ? 'Clore (déjà retiré)' : 'Retirer le contenu'}</button>
        <button className="btn" disabled={busy || suspend} onClick={() => void go('keep')}>Garder</button>
      </div>
    </article>
  )
}

export default function Moderation() {
  const [data, setData] = useState<ModList | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => { modList().then((d) => { setData(d); setError('') }).catch((e) => setError(explain(e))) }, [])
  useEffect(load, [load])
  return (
    <>
      <div className="head"><div><h1>Modération</h1><p className="muted" style={{ marginTop: 6 }}>Signalements des membres. Chaque décision envoie un avis motivé à l’auteur et à la personne qui a signalé.</p></div></div>
      <Err>{error}</Err>
      {!data && !error && <p className="muted">Chargement…</p>}
      {data && (
        <>
          <section className="stack" style={{ maxWidth: 760 }}>
            <h2>À traiter ({data.open.length})</h2>
            {!data.open.length && <p className="muted">Aucun signalement en attente.</p>}
            {data.open.map((r) => <Decide key={r.id} r={r} data={data} onDone={load} />)}
          </section>
          {data.done.length > 0 && (
            <section className="stack" style={{ maxWidth: 760 }}>
              <h2>Derniers traités</h2>
              {data.done.map((r) => (
                <div key={r.id} className="small mod-done">
                  <b>{r.status === 'removed' ? 'Retiré' : 'Gardé'}</b> · {KIND[r.kind]} · {reasonLabel(r.reason)} · {r.handled_at ? when(r.handled_at) : ''}
                  <br /><span className="muted">{r.decision_reason}</span>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </>
  )
}
