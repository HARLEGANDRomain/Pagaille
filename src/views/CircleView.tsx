import { useCallback, useEffect, useState } from 'react'
import * as api from '../lib/api'
import { explain } from '../lib/supabase'
import ChatPanel from '../components/ChatPanel'
import ReportButton from '../components/Report'
import Room, { SEATS } from '../components/Room'
import { useReaders } from '../lib/presence'
import { equippedItem } from '../lib/cosmetics'
import { markLook } from '../lib/bookmarks'
import { MarkCtx } from '../components/Bookmark'
import { booksOn, labelOf, orderOn, visibleLayout } from '../lib/shelves'
import { Shelf } from './Library'
import Plans from '../components/Plans'
import { Avatar, Bar, Err, Modal, DlgHead, Skeleton, useToast } from '../lib/ui'
import { useStore } from '../lib/store'
import { dayIdx, fmtMinutes, fullDate, groupEvents, pct, plural, STATUS_LABEL, timeAgo, totalOf } from '../lib/logic'
import type { Circle, CircleEvent, FeedItem, Member, ShelfDef, UserBook, WeekStat } from '../types'

/* ---------- fil « Ce qui s'est passé » ---------- */
type Ev = CircleEvent & { titles?: string[] }
const T = ({ t }: { t: string | null }) => (t ? <i className="bk">{t}</i> : null)

/** La phrase d'un événement, à la 3e personne ou au « tu ». */
function EventText({ e, me }: { e: Ev; me: boolean }) {
  const v = (il: string, tu: string) => (me ? tu : il)
  switch (e.kind) {
    case 'ajout': {
      const ts = e.titles?.filter(Boolean) ?? []
      if (ts.length > 1) {
        const shown = ts.slice(0, 3)
        return <>{v('a ajouté', 'as ajouté')} {ts.length} livres : {shown.map((t, i) => <span key={i}>{i ? ', ' : ''}<T t={t} /></span>)}{ts.length > 3 ? ` et ${ts.length - 3} autre${ts.length > 4 ? 's' : ''}` : ''}</>
      }
      return <>{v('a ajouté', 'as ajouté')} <T t={e.work_title} /> à {v('sa', 'ta')} bibliothèque</>
    }
    case 'debut': return <>{v('a commencé', 'as commencé')} <T t={e.work_title} /></>
    case 'fini': return <>{v('a terminé', 'as terminé')} <T t={e.work_title} /></>
    case 'abandon': return <>{v('a laissé de côté', 'as laissé de côté')} <T t={e.work_title} /></>
    case 'lecture': {
      const what = e.n ? plural(e.n, 'page') : e.minutes ? fmtMinutes(e.minutes) : 'un moment'
      return <>{v('a lu', 'as lu')} {what}{e.work_title ? <> de <T t={e.work_title} /></> : ''}{e.n && e.minutes ? ` en ${fmtMinutes(e.minutes)}` : ''}{e.with_circle ? ' avec le cercle' : ''}</>
    }
    case 'serie': return <>{v('tient', 'tiens')} sa lecture depuis <b>{plural(e.n ?? 0, 'semaine')}</b> d’affilée</>
    case 'missions': return <>{v('a validé', 'as validé')} toutes {v('ses', 'tes')} missions de la semaine</>
    default: return null
  }
}

const FEED_STEP = 12

function EventFeed({ events, nameOf, uid, onCheer }: { events: CircleEvent[]; nameOf: (id: string) => Member | undefined; uid: string; onCheer: (e: CircleEvent) => void }) {
  const [n, setN] = useState(FEED_STEP)
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60e3); return () => clearInterval(t) }, []) // « 5 min » reste juste
  const list = groupEvents(events)
  if (!list.length) return <p className="empty">Rien pour l’instant. Les livres ajoutés, les lectures et les livres terminés apparaîtront ici.</p>
  return (
    <>
      {list.slice(0, n).map((e) => {
        const me = e.user_id === uid, m = nameOf(e.user_id)
        const cheerable = (e.kind === 'fini' || e.kind === 'abandon') && !!e.user_book_id
        return (
          <div className={`member event ev-${e.kind}`} key={e.id}>
            <Avatar name={e.display_name} color={m?.avatar_color} url={m?.avatar_url} me={me} />
            <p className="small"><b>{me ? 'Tu' : e.display_name}</b> <EventText e={e} me={me} /></p>
            <span className="ev-side">
              <time className="ev-time" dateTime={e.at} title={fullDate(e.at)}>{timeAgo(e.at)}</time>
              {cheerable && <button className="cheer" aria-pressed={e.cheered_by_me} onClick={() => onCheer(e)} aria-label={`Bravo, ${e.cheer_count} pour l’instant`}>Bravo{e.cheer_count ? ` · ${e.cheer_count}` : ''}</button>}
            </span>
          </div>
        )
      })}
      {list.length > n && <div className="row" style={{ marginTop: 8 }}><button className="btn ghost sm" onClick={() => setN((x) => x + FEED_STEP)}>Voir plus ancien</button></div>}
    </>
  )
}

/* ---------- aucun cercle : créer ou rejoindre ---------- */
function Start() {
  const st = useStore()
  const toast = useToast()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Donne un nom à ton cercle.')
    setBusy(true); setError('')
    try { const c = await api.createCircle(name); toast(`Cercle « ${c.name} » créé. Partage son code pour inviter tes amis.`); await st.reload() }
    catch (err) { setError(explain(err)) } finally { setBusy(false) }
  }
  async function join(e: React.FormEvent) {
    e.preventDefault()
    if (code.trim().length < 6) return setError('Un code d’invitation fait 8 caractères.')
    setBusy(true); setError('')
    try { const c = await api.joinCircle(code); toast(`Tu as rejoint « ${c.name} ».`); await st.reload() }
    catch (err) { setError(explain(err)) } finally { setBusy(false) }
  }

  return (
    <>
      <div className="head"><div>
        <h1>Lire avec des amis</h1>
        <p className="muted" style={{ marginTop: 8, maxWidth: '62ch' }}>Un cercle est un petit groupe privé (12 personnes au plus), sur invitation. On additionne les pages de la semaine, on discute, on lit en même temps. Pas de classement.</p>
      </div></div>
      <div className="cols" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
        <form className="panel stack" onSubmit={join} noValidate data-perch="zone:rejoindre">
          <h2>J’ai un code d’invitation</h2>
          <label className="field">Code<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={12} placeholder="K7M2QX9A" style={{ letterSpacing: '.18em', fontWeight: 700 }} /></label>
          <button className="btn primary" disabled={busy}>Rejoindre</button>
        </form>
        <form className="panel stack" onSubmit={create} noValidate data-perch="zone:creer">
          <h2>Créer un cercle</h2>
          <label className="field">Nom du cercle<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Les Lents Lecteurs" /></label>
          <button className="btn" disabled={busy}>Créer</button>
        </form>
      </div>
      <div style={{ marginTop: 16 }}><Err>{error}</Err></div>
    </>
  )
}

/* ---------- bibliothèque d'un ami ----------
   Ses étagères, dans son ordre, avec ses couleurs de tranches et le bois qu'il a choisi.
   Seules les étagères qu'il montre apparaissent (la base ne renvoie d'ailleurs que leurs livres). */
function FriendLibrary({ m, onClose }: { m: Member; onClose: () => void }) {
  const [books, setBooks] = useState<UserBook[] | null>(null)
  const [look, setLook] = useState<{ equipped: Parameters<typeof equippedItem>[0]; shelf_layout: ShelfDef[] | null } | null>(null)
  const [error, setError] = useState('')
  const [sel, setSel] = useState<UserBook | null>(null)
  useEffect(() => {
    Promise.all([api.libraryOf(m.user_id), api.shelfLookOf(m.user_id).catch(() => ({ equipped: undefined, shelf_layout: null }))])
      .then(([b, l]) => { setBooks(b); setLook(l) })
      .catch((e) => setError(explain(e)))
  }, [m.user_id])
  const shelves = books && look ? visibleLayout(look.shelf_layout).map((d) => ({ d, bs: orderOn(d, booksOn(d, books)) })).filter(({ bs }) => bs.length) : []
  const shown = new Set(shelves.flatMap(({ bs }) => bs.map((b) => b.id)))
  // Son bois, et ses marque-pages (la couleur d'origine suit SON surligneur, pas celui de la personne qui regarde).
  const wood = { ...equippedItem(look?.equipped, 'shelf').vars, '--mk': equippedItem(look?.equipped, 'acc').vars!['--mark'] }
  return (
    <Modal drawer onClose={onClose} title={`Bibliothèque de ${m.display_name}`}>
      <DlgHead title={m.display_name} sub={books ? plural(shown.size, 'livre') : ''} onClose={onClose} />
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: -6 }}><ReportButton kind="profile" target={m.user_id} what={`le profil de ${m.display_name} (prénom, photo)`} label="Signaler ce profil" /></div>
      <Err>{error}</Err>
      {!books && !error && <Skeleton h={160} />}
      {books && !shown.size && <p className="muted">{m.display_name} n’a pas encore ajouté de livre, ou ne partage pas sa bibliothèque.</p>}
      {sel && (
        <div className="panel stack friend-book" role="status" style={{ gap: 4 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <b className="bk">{sel.work.title}</b>
            <button className="x" onClick={() => setSel(null)} aria-label="Fermer la fiche">×</button>
          </div>
          <span className="muted small">{sel.work.author}</span>
          <span className="small">{STATUS_LABEL[sel.status]}{sel.status === 'cours' && totalOf(sel) ? ` · ${pct(sel)} % du livre` : ''}{sel.rating ? ` · ${'★'.repeat(sel.rating)}` : ''}</span>
        </div>
      )}
      {shown.size > 0 && (
        <MarkCtx.Provider value={markLook(look?.equipped)}><div className="friend-shelves" style={wood as React.CSSProperties}>
          {shelves.map(({ d, bs }) => (
            <div key={d.id}>
              <div className="shelf-label"><h3>{labelOf(d)} <span className="muted num" style={{ fontWeight: 400 }}>{bs.length}</span></h3></div>
              <Shelf k={d.id} books={bs} empty="Rien sur cette étagère." readOnly onSpine={setSel} />
            </div>
          ))}
        </div></MarkCtx.Provider>
      )}
    </Modal>
  )
}

/* ---------- sous la pièce : qui lit, qui n'est pas encore assis ---------- */
function RoomLegend({ members, readers, uid, circleName }: { members: Member[]; readers: { id: string; name: string }[]; uid: string; circleName: string }) {
  const me = members.find((m) => m.user_id === uid)
  const others = readers.filter((r) => r.id !== uid)
  const standing = members.filter((m) => m.seat == null && m.user_id !== uid)
  return (
    <div className="room-legend small">
      <span>
        {others.length
          ? <><b>{others.map((r) => r.name).join(', ')}</b> {others.length > 1 ? 'lisent' : 'lit'} en ce moment : sa lampe est allumée.</>
          : <span className="muted">Personne ne lit en ce moment. Lance « Lire avec le cercle » : ta lampe s’allumera chez les autres.</span>}
      </span>
      {me && me.seat == null && <span><b>Choisis ta place :</b> touche un siège libre.</span>}
      {me && me.seat != null && <span className="muted">Touche un siège libre pour changer de place, ou ta place pour te lever.</span>}
      {standing.length > 0 && <span className="muted">Pas encore assis : {standing.map((m) => m.display_name).join(', ')}.</span>}
      {!members.length && <span className="muted">{circleName}</span>}
    </div>
  )
}

/* ---------- un cercle ---------- */
function CircleDetail({ circle, onStart }: { circle: Circle; onStart: (c: Circle) => void }) {
  const st = useStore()
  const toast = useToast()
  const [members, setMembers] = useState<Member[]>([])
  const [stats, setStats] = useState<WeekStat[]>([])
  const [feed, setFeed] = useState<FeedItem[]>([])
  const [events, setEvents] = useState<CircleEvent[]>([])
  const [error, setError] = useState('')
  const [friend, setFriend] = useState<Member | null>(null)
  const [loaded, setLoaded] = useState(false)
  const nameOf = useCallback((id: string) => members.find((m) => m.user_id === id), [members])
  const owner = members.find((m) => m.user_id === st.uid)?.role === 'owner'
  const readers = useReaders(circle.id, st.uid) // on écoute seulement : on se signale en lançant « Lire avec le cercle »

  const loadAll = useCallback(async () => {
    try {
      const [m, s, f, ev] = await Promise.all([api.listMembers(circle.id), api.weekStatsOf(circle.id), api.circleFeed(circle.id), api.circleEvents(circle.id)])
      setMembers(m); setStats(s); setFeed(f); setEvents(ev); setError('')
    } catch (e) { setError(explain(e)) } finally { setLoaded(true) }
  }, [circle.id])

  useEffect(() => { void loadAll() }, [loadAll])

  async function cheer(e: CircleEvent) {
    const id = e.user_book_id
    if (!id) return
    const on = !e.cheered_by_me, d = on ? 1 : -1
    setEvents((l) => l.map((x) => (x.user_book_id === id ? { ...x, cheered_by_me: on, cheer_count: x.cheer_count + d } : x)))
    setFeed((l) => l.map((x) => (x.user_book_id === id ? { ...x, cheered_by_me: on, cheer_count: x.cheer_count + d } : x)))
    try { await api.setCheer(st.uid, id, on) }
    catch (err) { toast(explain(err)); void loadAll() }
  }

  async function sit(seat: number | null) {
    const before = members
    setMembers((l) => l.map((m) => (m.user_id === st.uid ? { ...m, seat } : m)))
    try {
      await api.chooseSeat(circle.id, seat)
      toast(seat == null ? 'Tu t’es levé. Ta place est libre.' : `Tu t’assois sur ${SEATS[seat].kind}.`)
    } catch (e) { setMembers(before); toast(explain(e)); void loadAll() }
  }

  async function copyCode() {
    try { await navigator.clipboard.writeText(circle.invite_code); toast('Code copié.') }
    catch { toast(`Code : ${circle.invite_code}`) }
  }
  async function share() {
    const text = `Rejoins mon cercle de lecture « ${circle.name} » sur Pagaille. Code d’invitation : ${circle.invite_code}`
    if (navigator.share) { try { await navigator.share({ title: 'Pagaille', text }); return } catch { /* annulé */ } }
    try { await navigator.clipboard.writeText(text); toast('Invitation copiée.') } catch { toast(text) }
  }
  async function rotate() {
    if (!confirm('Changer le code ? L’ancien ne fonctionnera plus. Les membres actuels restent dans le cercle.')) return
    try { await api.rotateInvite(circle.id); await st.reload(); toast('Nouveau code créé.') } catch (e) { toast(explain(e)) }
  }
  async function leave() {
    if (!confirm(owner && members.length > 1 ? 'Tu es le propriétaire. Si tu pars, le cercle reste sans propriétaire. Quitter quand même ?' : 'Quitter ce cercle ?')) return
    try { await api.leaveCircle(circle.id, st.uid); await st.reload(); toast('Tu as quitté le cercle.') } catch (e) { toast(explain(e)) }
  }

  const total = stats.reduce((a, s) => a + s.pages, 0)
  const days = dayIdx() + 1

  if (!loaded) return <Skeleton h={300} />

  return (
    <>
      <div className="head">
        <div>
          <h1>{circle.name}</h1>
          <p className="muted" style={{ marginTop: 8, maxWidth: '62ch' }}>Ton cercle de lecture. Pas de classement : on additionne les pages, on ne les compare pas.</p>
        </div>
        <div className="row">{members.map((m) => <Avatar key={m.user_id} name={m.display_name} color={m.avatar_color} url={m.avatar_url} me={m.user_id === st.uid} />)}</div>
      </div>
      <Err>{error}</Err>
      <section data-perch="zone:piece" style={{ marginBottom: 24 }}>
        <Room members={members} feed={feed} total={total} goal={circle.weekly_goal_pages} readers={readers} uid={st.uid}
          ambiance={equippedItem(st.profile.equipped, 'scene').id} onSit={(seat) => void sit(seat)} onMember={setFriend} />
        <RoomLegend members={members} readers={readers} uid={st.uid} circleName={circle.name} />
      </section>
      <div className="cols">
        <div>
          <section className="panel stack" data-perch="zone:cercle-a">
            <h2>Cette semaine : {total} pages sur {circle.weekly_goal_pages}</h2>
            <Bar v={total} g={circle.weekly_goal_pages} mark />
            <p className="muted small">{total >= circle.weekly_goal_pages ? 'Objectif du cercle atteint. Bravo à tous.' : `Jour ${days} sur 7. Chaque page de chacun compte pour le groupe.`}</p>
            {stats.map((s) => (
              <div className="member" key={s.user_id} style={{ gridTemplateColumns: 'auto minmax(0,1fr) auto' }}>
                <Avatar name={s.display_name} color={nameOf(s.user_id)?.avatar_color} url={nameOf(s.user_id)?.avatar_url} me={s.user_id === st.uid} />
                <div>
                  <b>{s.user_id === st.uid ? `${s.display_name} (toi)` : s.display_name}</b>
                  <div className="muted small num">{plural(s.days, 'jour')} lu{s.days > 1 ? 's' : ''}, {s.minutes} min</div>
                </div>
                <span className="num"><b>{s.pages}</b> p.</span>
              </div>
            ))}
            <div className="row"><button className="btn primary" onClick={() => onStart(circle)}>Lire avec le cercle</button></div>
            <Plans circle={circle} members={members} onStart={() => onStart(circle)} />
          </section>

          <section>
            <h2>Ce qui s’est passé</h2>
            <p className="muted small" style={{ margin: '4px 0 8px' }}>Ajouts, lectures, livres terminés ou laissés de côté, séries tenues. Les livres n’apparaissent que pour les membres qui partagent leur bibliothèque.</p>
            <EventFeed events={events} nameOf={nameOf} uid={st.uid} onCheer={(e) => void cheer(e)} />
          </section>
        </div>

        <div className="stack" style={{ gap: 24 }}>
          <section className="panel stack" data-perch="zone:cercle-b">
            <h2>Discussion</h2>
            <ChatPanel circleId={circle.id} />
          </section>

          <section className="panel stack" data-perch="zone:cercle-c">
            <h2>Membres</h2>
            {members.map((m) => (
              <div className="member" key={m.user_id} style={{ borderTop: 0, padding: '6px 0' }}>
                <Avatar name={m.display_name} color={m.avatar_color} url={m.avatar_url} me={m.user_id === st.uid} />
                <span>{m.display_name}{m.role === 'owner' && <span className="muted small"> · propriétaire</span>}</span>
                {m.user_id !== st.uid && <button className="btn ghost sm" onClick={() => setFriend(m)}>Sa bibliothèque</button>}
              </div>
            ))}
            <hr className="rule" />
            <p className="small muted">Code d’invitation</p>
            <p className="invite">{circle.invite_code}</p>
            <div className="row">
              <button className="btn sm" onClick={share}>Inviter</button>
              <button className="btn ghost sm" onClick={copyCode}>Copier le code</button>
              {owner && <button className="btn ghost sm" onClick={rotate}>Changer le code</button>}
            </div>
            <p className="muted small">Toute personne qui a ce code peut rejoindre le cercle. Change-le si tu l’as partagé trop largement.</p>
            <div className="row"><button className="btn ghost sm" onClick={leave}>Quitter le cercle</button>{!owner && <ReportButton kind="circle" target={circle.id} what={`le nom du cercle « ${circle.name} »`} label="Signaler le nom du cercle" />}</div>
          </section>
        </div>
      </div>
      {friend && <FriendLibrary m={friend} onClose={() => setFriend(null)} />}
    </>
  )
}

export default function CircleView({ onStart }: { onStart: (c: Circle) => void }) {
  const st = useStore()
  const [i, setI] = useState(0)
  const [adding, setAdding] = useState(false)
  if (!st.circles.length) return <Start />
  const circle = st.circles[Math.min(i, st.circles.length - 1)]
  return (
    <>
      {(st.circles.length > 1 || adding) && (
        <div className="row" style={{ marginBottom: 16 }} role="group" aria-label="Tes cercles">
          {st.circles.map((c, k) => <button key={c.id} className="chip" aria-pressed={k === i} onClick={() => setI(k)}>{c.name}</button>)}
        </div>
      )}
      <CircleDetail key={circle.id} circle={circle} onStart={onStart} />
      <div style={{ marginTop: 40 }}>
        {!adding ? <button className="btn ghost sm" onClick={() => setAdding(true)}>Rejoindre ou créer un autre cercle</button> : <Start />}
      </div>
    </>
  )
}
