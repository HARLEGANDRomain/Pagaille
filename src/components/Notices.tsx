/* Avis de modération non lus : à l'auteur d'un contenu retiré (motifs, règle, recours) et à qui l'a signalé (suite donnée).
   Une fenêtre à la fois ; « J'ai compris » les marque lus. */
import { useEffect, useState } from 'react'
import { markNoticeRead, unreadNotices, type Notice } from '../lib/moderation'
import { DlgHead, Modal } from '../lib/ui'

export default function Notices() {
  const [list, setList] = useState<Notice[]>([])
  // À l'ouverture, puis à chaque changement d'onglet ou retour sur l'appli (requête légère, sans temps réel).
  useEffect(() => {
    const load = () => { if (document.visibilityState === 'visible') unreadNotices().then((l) => setList((cur) => (cur.length ? cur : l))).catch(() => { /* on réessaiera */ }) }
    load()
    window.addEventListener('hashchange', load); document.addEventListener('visibilitychange', load)
    return () => { window.removeEventListener('hashchange', load); document.removeEventListener('visibilitychange', load) }
  }, [])
  const n = list[0]
  if (!n) return null
  const done = () => { void markNoticeRead(n.id).catch(() => {}); setList((l) => l.slice(1)) }
  return (
    <Modal title={n.title} onClose={done}>
      <DlgHead title={n.title} sub={new Date(n.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} onClose={done} />
      <div className="stack notice-body">
        {n.body.split('\n\n').map((p, i) => <p key={i}>{p}</p>)}
        <div><button className="btn primary" onClick={done}>J’ai compris{list.length > 1 ? ` (${list.length - 1} autre${list.length > 2 ? 's' : ''})` : ''}</button></div>
      </div>
    </Modal>
  )
}
