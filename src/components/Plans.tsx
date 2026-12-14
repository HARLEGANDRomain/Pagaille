/* Lectures communes planifiées : on fixe un rendez-vous (jour, heure, durée), chacun dit s'il vient,
   et à l'heure dite le rendez-vous propose de lancer « Lire avec le cercle ». */
import { useCallback, useEffect, useState } from 'react'
import * as api from '../lib/api'
import { explain } from '../lib/supabase'
import { iso } from '../lib/logic'
import { Avatar, Err, useToast } from '../lib/ui'
import ReportButton from './Report'
import { useStore } from '../lib/store'
import type { Circle, CirclePlan, Member } from '../types'

const DURATIONS = [15, 20, 30, 45, 60, 90]

/** Prochaine heure ronde, au plus tôt dans 30 min ; le soir à 21 h si on est en journée. */
function defaultSlot(now = new Date()) {
  const d = new Date(now)
  if (d.getHours() < 20) d.setHours(21, 0, 0, 0)
  else { d.setMinutes(0, 0, 0); d.setHours(d.getHours() + (now.getMinutes() > 30 ? 2 : 1)) }
  return { date: iso(d), time: `${String(d.getHours()).padStart(2, '0')}:00` }
}

export const fmtPlan = (p: Pick<CirclePlan, 'starts_at' | 'minutes'>) => {
  const d = new Date(p.starts_at)
  const day = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  return `${day} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}, ${p.minutes} min`
}

/** État d'un rendez-vous : à venir, c'est l'heure (10 min avant jusqu'à la fin), terminé. */
export function planPhase(p: Pick<CirclePlan, 'starts_at' | 'minutes'>, now = Date.now()): 'avenir' | 'maintenant' | 'fini' {
  const s = new Date(p.starts_at).getTime(), e = s + p.minutes * 60e3
  return now > e ? 'fini' : now >= s - 10 * 60e3 ? 'maintenant' : 'avenir'
}

/** Fichier agenda (.ics) pour ajouter le rendez-vous à son calendrier. */
function icsOf(p: CirclePlan, circle: Circle) {
  const f = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const s = new Date(p.starts_at).getTime()
  const esc = (t: string) => t.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pagaille//FR', 'BEGIN:VEVENT',
    `UID:${p.id}@pagaille`, `DTSTAMP:${f(Date.now())}`, `DTSTART:${f(s)}`, `DTEND:${f(s + p.minutes * 60e3)}`,
    `SUMMARY:${esc(`Lecture commune · ${circle.name}`)}`,
    `DESCRIPTION:${esc((p.note ? p.note + '\n' : '') + 'Ouvre Pagaille et lance « Lire avec le cercle ».')}`,
    'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY', 'DESCRIPTION:Lecture commune dans 10 minutes', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
}

export default function Plans({ circle, members, onStart }: { circle: Circle; members: Member[]; onStart: () => void }) {
  const st = useStore()
  const toast = useToast()
  const [plans, setPlans] = useState<CirclePlan[] | null>(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState(false)
  const [slot, setSlot] = useState(defaultSlot)
  const [minutes, setMinutes] = useState(30)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [, tick] = useState(0)
  const owner = members.find((m) => m.user_id === st.uid)?.role === 'owner'
  const who = (id: string) => members.find((m) => m.user_id === id)

  const load = useCallback(async () => {
    try { setPlans(await api.listPlans(circle.id)); setError('') }
    catch (e) { setPlans([]); setError(explain(e)) }
  }, [circle.id])
  useEffect(() => { void load() }, [load])
  // Chaque minute : « c'est maintenant » apparaît ou disparaît sans recharger la page.
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60e3); return () => clearInterval(t) }, [])

  async function create(e: React.FormEvent) {
    e.preventDefault()
    const start = new Date(`${slot.date}T${slot.time}`)
    if (Number.isNaN(start.getTime())) return setError('Choisis un jour et une heure.')
    if (start.getTime() < Date.now() - 5 * 60e3) return setError('Ce moment est déjà passé.')
    setBusy(true); setError('')
    try {
      const p = await api.createPlan(st.uid, circle.id, { starts_at: start.toISOString(), minutes, note: note.trim() || null })
      setPlans((l) => [...(l ?? []), p].sort((a, b) => a.starts_at.localeCompare(b.starts_at)))
      // Annoncé dans la discussion : ceux qui ne passent pas par cette page le voient aussi.
      void api.sendMessage(st.uid, circle.id, `Lecture commune prévue ${fmtPlan(p)}${p.note ? ` : ${p.note}` : ''}. Qui vient ? (onglet Cercle)`).catch(() => {})
      toast('Lecture commune planifiée.')
      setForm(false); setNote(''); setSlot(defaultSlot())
    } catch (err) { setError(explain(err)) } finally { setBusy(false) }
  }

  async function going(p: CirclePlan, on: boolean) {
    setPlans((l) => l?.map((x) => (x.id === p.id ? { ...x, going: on ? [...x.going, st.uid] : x.going.filter((y) => y !== st.uid) } : x)) ?? l)
    try { await api.setGoing(st.uid, p.id, on) } catch (e) { toast(explain(e)); void load() }
  }
  async function cancel(p: CirclePlan) {
    if (!confirm('Annuler cette lecture commune ?')) return
    try {
      await api.deletePlan(p.id)
      setPlans((l) => l?.filter((x) => x.id !== p.id) ?? l)
      void api.sendMessage(st.uid, circle.id, `Lecture commune du ${fmtPlan(p)} annulée.`).catch(() => {})
      toast('Lecture commune annulée.')
    } catch (e) { toast(explain(e)) }
  }
  function addToCalendar(p: CirclePlan) {
    const url = URL.createObjectURL(new Blob([icsOf(p, circle)], { type: 'text/calendar' }))
    const a = document.createElement('a')
    a.href = url; a.download = `lecture-commune-${iso(new Date(p.starts_at))}.ics`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const list = (plans ?? []).filter((p) => planPhase(p) !== 'fini')

  return (
    <div className="plans stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3>Lectures communes prévues</h3>
        {!form && <button className="btn sm" onClick={() => setForm(true)}>Planifier</button>}
      </div>
      {form && (
        <form className="plan-form stack" onSubmit={create} style={{ gap: 10 }}>
          <div className="plan-grid">
            <div className="field"><label htmlFor="pl-date">Jour</label><input id="pl-date" type="date" min={iso(new Date())} value={slot.date} onChange={(e) => setSlot({ ...slot, date: e.target.value })} required /></div>
            <div className="field"><label htmlFor="pl-time">Heure</label><input id="pl-time" type="time" value={slot.time} onChange={(e) => setSlot({ ...slot, time: e.target.value })} required /></div>
            <div className="field"><label htmlFor="pl-min">Durée</label>
              <select id="pl-min" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{DURATIONS.map((n) => <option key={n} value={n}>{n} min</option>)}</select>
            </div>
          </div>
          <div className="field"><label htmlFor="pl-note">Un mot (facultatif)</label>
            <input id="pl-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Chacun son livre, ou « on avance tous dans Dune »" />
          </div>
          <div className="row">
            <button className="btn primary sm" disabled={busy}>{busy ? 'Enregistrement…' : 'Planifier et prévenir le cercle'}</button>
            <button type="button" className="btn ghost sm" onClick={() => { setForm(false); setError('') }}>Annuler</button>
          </div>
        </form>
      )}
      <Err>{error}</Err>
      {plans && !list.length && !form && !error && <p className="muted small">Aucune pour l’instant. Fixe un moment : tout le monde lit en même temps, chacun son livre.</p>}
      {list.map((p) => {
        const now = planPhase(p) === 'maintenant'
        const me = p.going.includes(st.uid)
        const by = who(p.created_by)
        return (
          <div key={p.id} className={`plan${now ? ' now' : ''}`}>
            <div className="stack" style={{ gap: 2 }}>
              {now && <span className="kicker">C’est maintenant</span>}
              <b>{fmtPlan(p)}</b>
              {p.note && <span className="small">{p.note}</span>}
              <span className="muted small">Proposée par {p.created_by === st.uid ? 'toi' : by?.display_name ?? 'un membre'}</span>
            </div>
            <div className="row" style={{ gap: 4 }} aria-label={`${p.going.length} participant${p.going.length > 1 ? 's' : ''}`}>
              {p.going.map((id) => { const m = who(id); return m ? <span key={id} title={m.display_name}><Avatar name={m.display_name} color={m.avatar_color} url={m.avatar_url} me={id === st.uid} size={26} /></span> : null })}
              {!p.going.length && <span className="muted small">Personne n’a encore répondu.</span>}
            </div>
            <div className="row" style={{ gap: 6 }}>
              {now && <button className="btn primary sm" onClick={onStart}>Rejoindre la lecture</button>}
              <button className="btn sm" aria-pressed={me} onClick={() => void going(p, !me)}>{me ? 'Je viens ✓' : 'Je viens'}</button>
              <button className="btn ghost sm" onClick={() => addToCalendar(p)}>Ajouter à mon agenda</button>
              {(p.created_by === st.uid || owner) && <button className="btn ghost sm" onClick={() => void cancel(p)}>Annuler</button>}
              {p.note && p.created_by !== st.uid && <ReportButton kind="plan" target={p.id} what={`le mot de ${by?.display_name ?? 'un membre'} : « ${p.note} »`} />}
            </div>
          </div>
        )
      })}
    </div>
  )
}
