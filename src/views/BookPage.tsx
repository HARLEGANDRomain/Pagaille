import { useEffect, useRef, useState } from 'react'
import { getNote, removeBook, saveNote, saveSynopsis, switchEdition, updateBook } from '../lib/api'
import { explain } from '../lib/supabase'
import { pct, STATUS_LABEL, totalOf } from '../lib/logic'
import { FORMAT_LABEL } from '../lib/openlibrary'
import { ext } from '../lib/extimg'
import { editionsFor, synopsisFor } from '../lib/booksearch'
import { autoSpineWidth, Bar, Cover, coverOf, Err, Pill, Spine, SPINE_MAX, SPINE_MIN, spineWidth, Synopsis, useToast } from '../lib/ui'
import { inkFor, isHex, isStatusShelf, labelOf, layoutOf, spineOf } from '../lib/shelves'
import { SPINES } from '../lib/logic'
import { cropToBlob, removeOwnImage, uploadImage } from '../lib/images'
import { genresOf } from '../lib/genres'
import GenrePicker from '../components/GenrePicker'
import { useStore } from '../lib/store'
import type { EditionHit, Status, UserBook } from '../types'

const ORDER: Status[] = ['cours', 'lire', 'fini', 'pause', 'abandon']
const PRESETS = [...SPINES.map(([c]) => c), '#F2EDE4', '#9BB7A4', '#E89AA8', '#3E6B9E', '#101010']

/** Sélecteur natif : l'aperçu suit pendant qu'on choisit (input), l'enregistrement se fait une fois le choix fermé (change).
    En React, onChange suit chaque mouvement : on écoute donc le vrai « change » du navigateur. */
function ColorInput({ value, onLive, onCommit }: { value: string; onLive: (v: string) => void; onCommit: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const cb = useRef(onCommit)
  cb.current = onCommit
  useEffect(() => {
    const el = ref.current!
    const f = () => cb.current(el.value)
    el.addEventListener('change', f)
    return () => el.removeEventListener('change', f)
  }, [])
  return <input ref={ref} type="color" value={value} onChange={(e) => onLive(e.target.value)} aria-label="Couleur libre de la tranche" />
}

/** Couleur de la tranche : pastilles + couleur libre. Le texte passe en noir ou en blanc selon le fond, pour rester lisible. */
function SpineColor({ b, shown, onLive, onPick }: { b: UserBook; shown: string; onLive: (c: string | null) => void; onPick: (c: string | null) => void }) {
  return (
    <div className="stack" style={{ gap: 8 }}>
      <p className="small" style={{ fontWeight: 500 }}>Couleur</p>
      <div className="row" style={{ gap: 6 }} role="group" aria-label="Couleurs proposées">
        {PRESETS.map((p) => (
          <button key={p} type="button" className="swatch" style={{ background: p, color: inkFor(p) }} aria-label={`Tranche ${p}`} aria-pressed={isHex(b.spine_color) && b.spine_color!.toLowerCase() === p.toLowerCase()} onClick={() => onPick(p)}>Aa</button>
        ))}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <label className="row small" style={{ gap: 6 }}>Couleur libre
          <ColorInput value={shown.toLowerCase()} onLive={onLive} onCommit={(v) => { onLive(null); onPick(v) }} />
        </label>
        {b.spine_color && <button type="button" className="btn ghost sm" onClick={() => onPick(null)}>Couleur d’origine</button>}
      </div>
    </div>
  )
}

/** Épaisseur de la tranche en px, ou automatique (d'après le nombre de pages). Aperçu en direct, enregistrement au lâcher. */
function SpineThickness({ b, live, onLive, onPick }: { b: UserBook; live: number | null; onLive: (w: number | null) => void; onPick: (w: number | null) => void }) {
  const auto = autoSpineWidth(b)
  const isAuto = b.spine_width == null
  const shown = live ?? spineWidth(b)
  const [txt, setTxt] = useState(String(shown))
  useEffect(() => setTxt(String(shown)), [shown])
  const commitTxt = () => {
    const n = Math.round(Number(txt))
    if (!Number.isFinite(n) || n < SPINE_MIN || n > SPINE_MAX) { setTxt(String(spineWidth(b))); return }
    if (n !== spineWidth(b) || isAuto) onPick(n)
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <p className="small" style={{ fontWeight: 500 }}>Épaisseur</p>
      <div className="row" style={{ gap: 6 }} role="radiogroup" aria-label="Épaisseur de la tranche">
        <button type="button" className="chip sm" role="radio" aria-checked={isAuto} onClick={() => isAuto || onPick(null)}>Automatique{totalOf(b) ? ` (${auto} px, d’après ${totalOf(b)} pages)` : ` (${auto} px)`}</button>
        <button type="button" className="chip sm" role="radio" aria-checked={!isAuto} onClick={() => isAuto && onPick(auto)}>Choisie</button>
      </div>
      <div className="row thickness" style={{ gap: 10 }}>
        <input type="range" min={SPINE_MIN} max={SPINE_MAX} step={1} value={shown} aria-label="Épaisseur en pixels"
          onChange={(e) => onLive(Number(e.target.value))}
          onPointerUp={(e) => { const v = Number((e.target as HTMLInputElement).value); onLive(null); onPick(v) }}
          onKeyUp={(e) => { const v = Number((e.target as HTMLInputElement).value); onLive(null); if (v !== spineWidth(b)) onPick(v) }} />
        <label className="row small" style={{ gap: 4 }}>
          <input className="search num" type="number" inputMode="numeric" min={SPINE_MIN} max={SPINE_MAX} value={txt} style={{ width: 72 }}
            onChange={(e) => setTxt(e.target.value)} onBlur={commitTxt} onKeyDown={(e) => { if (e.key === 'Enter') commitTxt() }} aria-label="Épaisseur en pixels" /> px
        </label>
      </div>
      <p className="muted small">De {SPINE_MIN} à {SPINE_MAX} px. Toucher la règle ou écrire un nombre passe en épaisseur choisie.</p>
    </div>
  )
}
const LOOK_KEY = 'pagaille.bookpage.look'

/** « Retour » avec une vraie icône (pas un caractère flèche), au trait comme les icônes de la barre. */
function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="btn ghost sm back" onClick={onClick}>
      <svg className="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
      Retour
    </button>
  )
}

/* Page d'un livre. En haut, ce qui sert : avancement, lecture, statut, résumé, note, étagères.
   En bas, repliable : l'apparence (couverture, couleur et épaisseur de la tranche). Ouvert ou fermé, c'est retenu sur l'appareil. */
export default function BookPage({ id, onBack, onRead }: { id: string; onBack: () => void; onRead: (b: UserBook) => void }) {
  const st = useStore()
  const toast = useToast()
  const b = st.books.find((x) => x.id === id)
  const [note, setNote] = useState('')
  const [noteLoaded, setNoteLoaded] = useState(false)
  const [error, setError] = useState('')
  const [eds, setEds] = useState<EditionHit[] | null>(null)
  const [showEds, setShowEds] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [coverOpen, setCoverOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [editGenres, setEditGenres] = useState(false)
  const [synLoading, setSynLoading] = useState(false)
  const [synMissing, setSynMissing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const lookRef = useRef<HTMLDetailsElement>(null)
  const [lookOpen, setLookOpen] = useState(() => { try { return localStorage.getItem(LOOK_KEY) === '1' } catch { return false } })
  const [liveColor, setLiveColor] = useState<string | null>(null)
  const [liveWidth, setLiveWidth] = useState<number | null>(null)
  useEffect(() => { try { localStorage.setItem(LOOK_KEY, lookOpen ? '1' : '0') } catch { /* sans effet */ } }, [lookOpen])

  useEffect(() => { void getNote(id).then((n) => { setNote(n); setNoteLoaded(true) }).catch(() => setNoteLoaded(true)) }, [id])

  // Livre sans résumé en base : on le cherche une fois, puis on le range pour tout le monde.
  const needSyn = !!b && !b.work.synopsis
  useEffect(() => {
    if (!b || b.work.synopsis) return
    let live = true
    setSynLoading(true); setSynMissing(false)
    void (async () => {
      const text = await synopsisFor({ title: b.work.title, author: b.work.author, isbn: b.edition?.isbn13 })
      if (!live) return
      if (!text) { setSynMissing(true); setSynLoading(false); return }
      const kept = await saveSynopsis(b.work_id, text).catch(() => null)
      if (!live) return
      st.setBook({ ...b, work: { ...b.work, synopsis: kept ?? text } })
      setSynLoading(false)
    })()
    return () => { live = false }
  }, [id, needSyn]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!b) {
    return (
      <div className="book-page">
        <BackButton onClick={onBack} />
        <div className="panel stack" style={{ marginTop: 16 }}><h2>Livre introuvable</h2><p className="muted">Il a peut-être été retiré de ta bibliothèque.</p></div>
      </div>
    )
  }
  const total = totalOf(b)

  async function run<T>(f: () => Promise<T>): Promise<T | undefined> {
    setError('')
    try { return await f() } catch (e) { setError(explain(e)) }
  }

  const move = (s: Status) => run(async () => {
    const r = await st.move(b, s)
    toast(`« ${b.work.title} » : ${STATUS_LABEL[s].toLowerCase()}.`, () => void r.undo())
    if (r.passed) toast(`Ta pile dépasse ${r.passed[1]}.`)
  })

  const setWidth = (w: number | null) => run(async () => {
    const v = w == null ? null : Math.max(SPINE_MIN, Math.min(SPINE_MAX, Math.round(w)))
    st.setBook({ ...b, spine_width: v })
    try { st.setBook(await updateBook(b.id, { spine_width: v })) } catch (e) { st.setBook(b); throw e }
  })

  /** Ouvre l'apparence et y descend (toucher la couverture en haut de page). */
  async function showLook(covers = false) {
    setLookOpen(true)
    if (covers) await openCovers()
    requestAnimationFrame(() => lookRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const setSpine = (c: string | null) => run(async () => {
    st.setBook({ ...b, spine_color: c }) // l'aperçu suit tout de suite
    try { st.setBook(await updateBook(b.id, { spine_color: c })) } catch (e) { st.setBook(b); throw e }
  })

  const toggleShelf = (id: string) => run(async () => {
    const cur = b.shelves ?? []
    await st.tagBook(b, cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])
  })

  const rate = (n: number) => run(async () => st.setBook(await updateBook(b.id, { rating: b.rating === n ? null : n })))

  const commitNote = () => run(async () => { await saveNote(st.uid, b.id, note); void st.reload() })

  async function loadEds() {
    if (eds) return
    try { setEds(await editionsFor({ title: b!.work.title, author: b!.work.author, olWorkId: b!.work.ol_work_id })) } catch { setEds([]) }
  }
  async function openEditions() { setShowEds(true); await loadEds() }
  async function openCovers() { setCoverOpen(true); await loadEds() }

  const setCover = (url: string | null) => run(async () => {
    const old = b.custom_cover_url
    st.setBook(await updateBook(b.id, { custom_cover_url: url }))
    if (old && old !== url) void removeOwnImage(old)
    toast(url ? 'Couverture changée.' : 'Couverture d’origine rétablie.')
    setCoverOpen(false)
  })

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setUploading(true)
    await run(async () => {
      const blob = await cropToBlob(f, 600, 900)
      const url = await uploadImage('covers', st.uid, b!.id, blob)
      const old = b!.custom_cover_url
      st.setBook(await updateBook(b!.id, { custom_cover_url: url }))
      if (old) void removeOwnImage(old)
      toast('Ta photo est maintenant la couverture de ce livre.')
      setCoverOpen(false)
    })
    setUploading(false)
  }

  const saveGenres = (g: string[]) => run(async () => { st.setBook(await updateBook(b.id, { genres: g })) })

  const pick = (e: EditionHit) => run(async () => {
    st.setBook(await switchEdition(st.uid, b, e))
    toast(e.pages ? `Édition changée : ${e.pages} pages.` : 'Édition changée. Le nombre de pages reste le même.')
    setShowEds(false)
  })

  const remove = () => run(async () => {
    await removeBook(b.id)
    await st.reload()
    toast(`« ${b.work.title} » retiré de ta bibliothèque.`)
    onBack()
  })

  const preview: UserBook = { ...b, spine_color: liveColor ?? b.spine_color, spine_width: liveWidth ?? b.spine_width }

  return (
    <div className="book-page">
      <BackButton onClick={onBack} />

      <header className="book-hero">
        <div className="stack" style={{ gap: 6 }}>
          <Cover title={b.work.title} author={b.work.author} url={coverOf(b)} onClick={() => void showLook(true)} />
        </div>
        <div className="stack" style={{ gap: 10, minWidth: 0 }}>
          <div>
            <h1 className="bk">{b.work.title}</h1>
            <p className="muted" style={{ marginTop: 4 }}>{b.work.author}</p>
          </div>
          <div className="row" style={{ gap: 6 }}><Pill status={b.status} />{genresOf(b).map((g) => <span key={g} className="pill">{g}</span>)}</div>
          {total > 0 && (
            <div className="stack" style={{ gap: 6, maxWidth: 420 }}>
              <Bar v={b.page} g={total} />
              <p className="small num">Page {b.page} sur {total} <span className="pct-chip">{pct(b)} % du livre</span></p>
            </div>
          )}
          {b.edition && <p className="muted small">{[b.edition.format !== 'autre' ? FORMAT_LABEL[b.edition.format] : null, b.edition.publisher, b.edition.published_year].filter(Boolean).join(', ')}</p>}
          {b.status !== 'fini' && <div className="row"><button className="btn primary" onClick={() => onRead(b)}>Lire maintenant</button></div>}
        </div>
      </header>

      <Err>{error}</Err>

      <div className="book-grid">
        <div className="stack" style={{ gap: 22 }}>
          <section className="stack" style={{ gap: 8 }}>
            <h2>Résumé</h2>
            <Synopsis text={b.work.synopsis} loading={synLoading} empty={synMissing ? 'Aucun résumé trouvé pour ce livre.' : 'Pas encore de résumé.'} lines={8} />
          </section>

          <section className="stack" style={{ gap: 8 }}>
            <h2>Ton avis</h2>
            <div className="stars" role="group" aria-label="Note sur 5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} className={(b.rating ?? 0) >= n ? 'on' : ''} onClick={() => rate(n)} aria-label={`${n} sur 5`} aria-pressed={b.rating === n}>★</button>
              ))}
            </div>
            <label className="field">Note personnelle (visible par toi seul)
              <textarea value={note} onChange={(e) => setNote(e.target.value)} onBlur={commitNote} disabled={!noteLoaded} placeholder="Ce qui t’a marqué, ce qui t’a lassé…" maxLength={5000} rows={5} />
            </label>
          </section>
        </div>

        <div className="stack" style={{ gap: 22 }}>
          <section className="panel stack" style={{ gap: 8 }}>
            <h3>Statut</h3>
            <div className="row" role="group" aria-label="Statut">
              {ORDER.map((s) => <button key={s} className="chip sm" aria-pressed={b.status === s} onClick={() => move(s)}>{STATUS_LABEL[s]}</button>)}
            </div>
          </section>

          <section className="panel stack" style={{ gap: 8 }}>
            <h3>Étagères</h3>
            <div className="row" style={{ gap: 6 }} role="group" aria-label="Ranger sur mes étagères">
              {layoutOf(st.profile.shelf_layout).filter((d) => !isStatusShelf(d.id)).map((d) => (
                <button key={d.id} className="chip sm" aria-pressed={!!b.shelves?.includes(d.id)} onClick={() => void toggleShelf(d.id)}>{labelOf(d)}</button>
              ))}
            </div>
            <span className="muted small">Gère tes étagères depuis la bibliothèque (« Organiser les étagères »).</span>
          </section>

          <section className="panel stack" style={{ gap: 10 }}>
            <h3>Détails</h3>
            {editGenres ? (
              <div className="stack" style={{ gap: 6 }}>
                <GenrePicker value={genresOf(b)} onChange={(g) => void saveGenres(g.length ? g : genresOf(b))} />
                <div><button className="btn ghost sm" onClick={() => setEditGenres(false)}>Terminé</button></div>
              </div>
            ) : (
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="small muted">Pas le bon genre ?</span>
                <button className="btn sm" onClick={() => setEditGenres(true)}>Modifier les genres</button>
              </div>
            )}
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="small muted">Un autre nombre de pages ?</span>
              {!showEds && <button className="btn sm" onClick={openEditions}>Changer d’édition</button>}
            </div>
            {showEds && (
              <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                {!eds && <p className="muted small" role="status">Chargement des éditions…</p>}
                {eds && !eds.length && <p className="muted small">Aucune autre édition trouvée.</p>}
                {eds?.map((e, i) => (
                  <button key={e.olEditionId ?? e.isbn13 ?? i} className="ed" aria-pressed={b.edition?.isbn13 === e.isbn13 && !!e.isbn13} onClick={() => pick(e)}>
                    <span className="small"><b>{e.format !== 'autre' ? FORMAT_LABEL[e.format] : 'Édition'}</b>{e.publisher ? `, ${e.publisher}` : ''}{e.year ? `, ${e.year}` : ''}</span>
                    <span className="num small">{e.pages ? `${e.pages} p.` : 'pages ?'}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <details ref={lookRef} className="look panel" open={lookOpen} onToggle={(e) => setLookOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>
          <span><b>Apparence</b> <span className="muted small">couverture, couleur et épaisseur de la tranche</span></span>
          <span className="look-mini" aria-hidden="true"><Spine b={preview} h={44} pct={pct(b)} perch={false} /></span>
        </summary>
        <div className="look-body">
          <section className="stack" style={{ gap: 10 }}>
            <h3>Couverture</h3>
            <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
              <div style={{ width: 90 }}><Cover title={b.work.title} author={b.work.author} url={coverOf(b)} onClick={() => void openCovers()} /></div>
              <div className="stack" style={{ gap: 8 }}>
                <p className="muted small">Choisis celle de ton édition, ou prends ton exemplaire en photo.</p>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
                <div className="row">
                  <button className="btn primary sm" disabled={uploading} onClick={() => fileRef.current?.click()}>{uploading ? 'Envoi…' : 'Importer une image'}</button>
                  {!coverOpen && <button className="btn sm" onClick={() => void openCovers()}>Autres éditions</button>}
                  {b.custom_cover_url && <button className="btn ghost sm" onClick={() => setCover(null)}>Couverture d’origine</button>}
                </div>
              </div>
            </div>
            {coverOpen && !eds && <p className="muted small" role="status">Recherche des couvertures des autres éditions…</p>}
            {coverOpen && eds && (() => {
              const seen = new Set<string>()
              const list = [b.edition?.cover_url, ...eds.map((e) => e.coverUrl)].filter((u): u is string => !!u && !seen.has(u) && !!seen.add(u)).slice(0, 18)
              return list.length ? (
                <div className="cover-grid">
                  {list.map((u) => (
                    <button key={u} className="cover-opt" aria-pressed={coverOf(b) === u} onClick={() => setCover(u === b.edition?.cover_url ? null : u)} aria-label="Choisir cette couverture">
                      <img src={ext(u)!} alt="" loading="lazy" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).hidden = true }} onLoad={(e) => { if (e.currentTarget.naturalWidth < 20) (e.currentTarget.parentElement as HTMLElement).hidden = true }} />
                    </button>
                  ))}
                </div>
              ) : <p className="muted small">Aucune autre couverture trouvée. Importe une photo de ton exemplaire.</p>
            })()}
          </section>

          <section className="stack" style={{ gap: 10 }}>
            <h3>Tranche</h3>
            <div className="spine-color">
              <div className="spine-preview" aria-hidden="true"><Spine b={preview} h={140} pct={pct(b)} perch={false} /></div>
              <div className="stack" style={{ gap: 16, minWidth: 0 }}>
                <SpineColor b={b} shown={liveColor ?? spineOf(b)[0]} onLive={setLiveColor} onPick={(c) => void setSpine(c)} />
                <SpineThickness b={b} live={liveWidth} onLive={setLiveWidth} onPick={(w) => void setWidth(w)} />
              </div>
            </div>
          </section>
        </div>
      </details>

      <div className="book-foot">
        {!confirmDel ? (
          <button className="btn ghost sm" onClick={() => setConfirmDel(true)}>Retirer de ma bibliothèque</button>
        ) : (
          <div className="row">
            <span className="small">Retirer aussi tes pages lues et ta note de ce livre ?</span>
            <button className="btn sm" onClick={remove}>Retirer</button>
            <button className="btn ghost sm" onClick={() => setConfirmDel(false)}>Garder</button>
          </div>
        )}
      </div>
    </div>
  )
}
