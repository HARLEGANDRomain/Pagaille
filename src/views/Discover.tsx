import { useEffect, useMemo, useRef, useState } from 'react'
import { CATALOG, type CatalogBook } from '../lib/catalog'
import { norm } from '../lib/logic'
import { GENRE_FAMILIES, GOOGLE_SUBJECT, short, upgradeGenre } from '../lib/genres'
import { booksForSubject, relevance, searchBooks } from '../lib/booksearch'
import { Cover } from '../lib/ui'
import { useStore } from '../lib/store'
import type { WorkHit } from '../types'

/* Découvrir : une sélection éditoriale (du moment, classiques) et des livres dans tes goûts.
   Chaque livre est retrouvé dans les catalogues pour afficher sa vraie couverture française et l'ajouter avec son édition. */

export type DiscoverPick = { title: string; author: string; pages: number | null; genre: string; hit?: WorkHit; description?: string | null }

const CACHE = 'pagaille.discover.v3'
const loadCache = (): Record<string, WorkHit | null> => { try { return JSON.parse(localStorage.getItem(CACHE) ?? '{}') } catch { return {} } }
const saveCache = (c: Record<string, WorkHit | null>) => { try { localStorage.setItem(CACHE, JSON.stringify(c)) } catch { /* plein */ } }

/** Retrouve chaque livre de la sélection dans les catalogues (3 à la fois, résultat gardé sur l'appareil). */
function useResolved(books: CatalogBook[]) {
  const [map, setMap] = useState<Record<string, WorkHit | null>>(loadCache)
  const ids = books.map((b) => b.id).join(',')
  useEffect(() => {
    let live = true
    const todo = books.filter((b) => !(b.id in map))
    let i = 0
    const worker = async () => {
      while (live && i < todo.length) {
        const b = todo[i++]
        let hit: WorkHit | null = null
        try {
          const r = await searchBooks(`${b.title} ${b.author}`)
          hit = r.find((h) => relevance(`${b.title} ${b.author}`, h.title, h.author) >= 0.75) ?? null
        } catch { continue } // réseau : on réessaiera à la prochaine visite
        if (!live) return
        // Seules les trouvailles sont gardées : un livre introuvable aujourd'hui sera recherché à nouveau la prochaine fois.
        setMap((m) => { const n = { ...m, [b.id]: hit }; if (hit) saveCache(Object.fromEntries(Object.entries(n).filter(([, v]) => v))); return n })
      }
    }
    void Promise.all([worker(), worker(), worker()])
    return () => { live = false }
  }, [ids]) // eslint-disable-line react-hooks/exhaustive-deps
  return map
}

function Card({ title, author, pages, hit, onPick, owned = false }: { title: string; author: string; pages?: number | null; hit?: WorkHit | null; onPick: () => void; owned?: boolean }) {
  const p = hit?.primary?.pages ?? hit?.pages ?? pages
  return (
    <div className="rec" data-perch={`decouvrir:${title}|${author}`}>
      <Cover title={title} author={author} url={hit?.coverUrl} onClick={owned ? undefined : onPick} />
      <div><b className="bk">{title}</b><br /><span className="muted small">{author}{p ? `, ${p} p.` : ''}</span></div>
      <div>{owned ? <span className="muted small">Déjà dans ta bibliothèque</span> : <button className="btn sm" onClick={onPick}>Ajouter à ma pile</button>}</div>
    </div>
  )
}

/** Recherche libre dans les catalogues (titre, auteur, ISBN), avec un court délai pendant la frappe. */
function useSearch(q: string) {
  const [state, setState] = useState<{ q: string; hits: WorkHit[]; loading: boolean; error: string }>({ q: '', hits: [], loading: false, error: '' })
  useEffect(() => {
    const v = q.trim()
    if (v.length < 2) { setState({ q: v, hits: [], loading: false, error: '' }); return }
    let live = true
    setState((s) => ({ ...s, loading: true, error: '' }))
    const t = setTimeout(() => {
      searchBooks(v)
        .then((hits) => { if (live) setState({ q: v, hits: hits.slice(0, 18), loading: false, error: '' }) })
        .catch(() => { if (live) setState({ q: v, hits: [], loading: false, error: 'La recherche ne répond pas. Vérifie ta connexion et réessaie.' }) })
    }, 350)
    return () => { live = false; clearTimeout(t) }
  }, [q])
  return state
}

export default function Discover({ onPick }: { onPick: (p: DiscoverPick) => void }) {
  const st = useStore()
  const tastes = st.profile.tastes.map(upgradeGenre)
  const [allGenres, setAllGenres] = useState(false)
  const [extra, setExtra] = useState<WorkHit[]>([])
  const [q, setQ] = useState('')
  const [refine, setRefine] = useState('')
  const found = useSearch(q)
  const have = useMemo(() => new Set(st.books.map((b) => norm(b.work.title))), [st.books])

  const sections = useMemo(() => {
    const pool = CATALOG.filter((c) => !have.has(norm(c.title)))
    const used = new Set<string>()
    const take = (arr: CatalogBook[], n: number) => {
      const r = arr.filter((c) => !used.has(c.id)).slice(0, n)
      r.forEach((c) => used.add(c.id))
      return r
    }
    const liked = (c: CatalogBook) => tastes.includes(upgradeGenre(c.genre)) || (tastes.includes('Classiques') && c.tags.includes('classique'))
    return {
      empty: !pool.length,
      taste: take(pool.filter(liked).sort((a, b) => (a.pages || 999) - (b.pages || 999)), 6),
      moment: take(pool.filter((c) => c.tags.includes('moment')), 6),
      classic: take(pool.filter((c) => c.tags.includes('classique')), 6),
    }
  }, [have, tastes.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps

  const resolved = useResolved([...sections.taste, ...sections.moment, ...sections.classic])

  // Dans tes goûts, au-delà de la sélection : des livres en français trouvés par genre (jusqu'à 3 genres).
  useEffect(() => {
    let live = true
    setExtra([])
    const subjects = tastes.slice(0, 3).map((t) => GOOGLE_SUBJECT[t]).filter(Boolean)
    if (!subjects.length) return
    void Promise.allSettled(subjects.map(booksForSubject)).then((rs) => {
      if (!live) return
      const seen = new Set([...have, ...CATALOG.map((c) => norm(c.title))])
      const out: WorkHit[] = []
      for (let i = 0; out.length < 12; i++) {
        let added = false
        for (const r of rs) {
          const h = r.status === 'fulfilled' ? r.value[i] : undefined
          if (h && !seen.has(norm(h.title))) { seen.add(norm(h.title)); out.push(h); added = true }
        }
        if (!added && rs.every((r) => r.status !== 'fulfilled' || i >= r.value.length)) break
      }
      setExtra(out)
    })
    return () => { live = false }
  }, [tastes.join('|'), have]) // eslint-disable-line react-hooks/exhaustive-deps

  async function toggle(g: string) {
    const next = tastes.includes(g) ? tastes.filter((x) => x !== g) : [...tastes, g]
    await st.patchProfile({ tastes: next })
  }

  const pickCat = (c: CatalogBook) => {
    const hit = resolved[c.id] ?? undefined
    // Le résumé affiché sur la carte est celui qui sera rangé avec le livre.
    onPick({ title: c.title, author: c.author, pages: c.pages || null, genre: upgradeGenre(c.genre), hit: hit ? { ...hit, description: c.resume ?? hit.description } : undefined, description: c.resume ?? hit?.description })
  }

  const Sec = ({ h, p, arr, more = [] }: { h: string; p: string; arr: CatalogBook[]; more?: WorkHit[] }) =>
    arr.length || more.length ? (
      <section>
        <h2>{h}</h2>
        {p && <p className="muted small" style={{ margin: '4px 0 18px', maxWidth: '60ch' }}>{p}</p>}
        <div className="grid">
          {arr.map((c) => <Card key={c.id} title={c.title} author={c.author} pages={c.pages} hit={resolved[c.id]} onPick={() => pickCat(c)} />)}
          {more.map((h) => <Card key={h.title + h.author} title={h.title} author={h.author} hit={h} onPick={() => onPick({ title: h.title, author: h.author, pages: h.pages, genre: h.genre, hit: h })} />)}
        </div>
      </section>
    ) : null

  // Recherche : affinage par genre, seulement avec les genres présents dans les résultats.
  const hitGenres = (h: WorkHit) => (h.genres?.length ? h.genres : [h.genre]).map(upgradeGenre)
  const resultGenres = useMemo(() => {
    const n = new Map<string, number>()
    for (const h of found.hits) for (const g of new Set(hitGenres(h))) n.set(g, (n.get(g) ?? 0) + 1)
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
  }, [found.hits])
  const hits = refine ? found.hits.filter((h) => hitGenres(h).includes(refine)) : found.hits
  useEffect(() => setRefine(''), [found.q])
  const searching = q.trim().length >= 2
  const searchRef = useRef<HTMLInputElement>(null)
  const clear = () => { setQ(''); searchRef.current?.focus() }

  return (
    <>
      <div className="head">
        <div>
          <h1>Découvrir</h1>
          <p className="muted" style={{ marginTop: 8, maxWidth: '62ch' }}>Cherche un livre précis, ou laisse-toi guider par tes genres préférés.</p>
        </div>
      </div>

      {/* Une seule barre d'outils : la recherche en grand, puis tes genres (ce qui oriente la sélection) juste dessous. */}
      <div className="discover-tools" data-perch="zone:gouts">
        <form role="search" className="searchbox" onSubmit={(e) => { e.preventDefault(); searchRef.current?.blur() }}>
          <svg className="searchbox-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></svg>
          <input ref={searchRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ('') } }}
            placeholder="Titre, auteur ou ISBN" aria-label="Chercher un livre" enterKeyHint="search" autoComplete="off" spellCheck={false} />
          {q && <button type="button" className="searchbox-clear" onClick={clear} aria-label="Effacer la recherche">×</button>}
        </form>

        {!searching && (
          <div className="genre-bar">
            <span className="genre-bar-label">Tes genres</span>
            <div className="genre-bar-chips" role="group" aria-label="Tes genres préférés">
              {tastes.map((g) => (
                <button key={g} className="chip sm on" onClick={() => void toggle(g)} aria-label={`Retirer ${g} de tes genres`}>{short(g)} <span aria-hidden="true">×</span></button>
              ))}
              {!tastes.length && <span className="muted small">Aucun pour l’instant : choisis-en pour avoir une sélection à ton goût.</span>}
              <button className="chip sm add" aria-expanded={allGenres} aria-controls="genre-panel" onClick={() => setAllGenres(!allGenres)}>{allGenres ? 'Fermer' : tastes.length ? '+ Modifier' : '+ Choisir mes genres'}</button>
            </div>
          </div>
        )}
        {!searching && allGenres && (
          <div id="genre-panel" className="genre-panel" role="group" aria-label="Tous les genres">
            {GENRE_FAMILIES.map((f) => (
              <div key={f.family} className="genre-fam">
                <span className="small muted">{f.family}</span>
                <div className="row" style={{ gap: 6 }}>
                  {f.genres.map((g) => <button key={g} className="chip sm" aria-pressed={tastes.includes(g)} onClick={() => void toggle(g)}>{short(g)}</button>)}
                </div>
              </div>
            ))}
            <div><button className="btn primary sm" onClick={() => setAllGenres(false)}>Terminé</button></div>
          </div>
        )}
      </div>

      {searching ? (
        <section aria-live="polite" className="results">
          <div className="results-head">
            <p className="small muted" role="status">
              {found.loading || found.q !== q.trim() ? 'Recherche…' : found.error ? '' : `${hits.length} résultat${hits.length > 1 ? 's' : ''} pour « ${found.q} »`}
            </p>
            {resultGenres.length > 1 && !found.loading && (
              <div className="row" style={{ gap: 6 }} role="group" aria-label="Affiner par genre">
                <button className="chip sm" aria-pressed={!refine} onClick={() => setRefine('')}>Tous</button>
                {resultGenres.map(([g, n]) => <button key={g} className="chip sm" aria-pressed={refine === g} onClick={() => setRefine(refine === g ? '' : g)}>{short(g)} <span className="muted num">{n}</span></button>)}
              </div>
            )}
          </div>
          {found.error && <p className="err" role="alert">{found.error}</p>}
          {!found.loading && !found.error && found.q === q.trim() && !found.hits.length && <p className="empty">Aucun livre trouvé. Essaie avec moins de mots, ou le nom de l’auteur.</p>}
          {hits.length > 0 && (
            <div className="grid">
              {hits.map((h, i) => (
                <Card key={(h.olWorkId ?? h.title + h.author) + i} title={h.title} author={h.author} hit={h} owned={have.has(norm(h.title))}
                  onPick={() => onPick({ title: h.title, author: h.author, pages: h.primary?.pages ?? h.pages, genre: h.genre, hit: h, description: h.description })} />
              ))}
            </div>
          )}
          <div style={{ marginTop: 24 }}><button className="btn ghost sm" onClick={clear}>Revenir à la sélection</button></div>
        </section>
      ) : (
        <>
        <Sec h="Dans tes goûts" p={tastes.length ? `D’après ${tastes.map(short).join(', ')}.` : ''} arr={sections.taste} more={extra} />
        <Sec h="Du moment" p="Les prix de l’automne et ce dont on parle." arr={sections.moment} />
        <Sec h="Les classiques qui se lisent bien" p="Ceux qu’on cite sans les avoir ouverts." arr={sections.classic} />
        {sections.empty && !extra.length && <p className="empty">Tu as tout ajouté. Respect.</p>}
        </>
      )}
    </>
  )
}
