import { itemById } from '../src/lib/cosmetics'
import { VARIANTS, bestStreakReward } from '../src/lib/trinkets/variants'
import { TERMS_VERSION } from '../src/views/Legal'
/* Faux Supabase en mémoire, utilisé UNIQUEMENT pour les essais d'interface hors ligne (MOCK=1).
   Il imite les tables, les déclencheurs utiles et quelques fonctions ; il ne prouve rien sur la vraie base. */
export { explain } from '../src/lib/explain'

type Row = Record<string, any>
const uid = () => crypto.randomUUID()
const day = (n: number) => { const d = new Date(Date.now() - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const ago = (n: number) => new Date(Date.now() - n * 864e5).toISOString()

const ME = 'u-me'
const db: Record<string, Row[]> = {
  profiles: [
    { id: ME, display_name: 'Romain', avatar_color: '#1D3F6E', avatar_url: null, tastes: ['Science-fiction', 'Art et design'], daily_minutes: 10, days_goal: 4, share_library: true, equipped: { shelf: 'shelf-chene', obj: 'obj-rien', scene: 'scene-pluie', acc: 'acc-jaune' } },
    { id: 'u-ines', display_name: 'Inès', avatar_color: '#7A2333', tastes: [], daily_minutes: 10, days_goal: 4, share_library: true, equipped: { shelf: 'shelf-noir', acc: 'acc-menthe', mpforme: 'mpforme-vague', mpmotif: 'mpmotif-rayures' },
      // Inès cache ses « Terminés » et montre son étagère « Saga » en premier.
      shelf_layout: [{ id: 'c-saga', name: 'Saga Game of Thrones', shown: true }, { id: 'cours', shown: true }, { id: 'lire', shown: true }, { id: 'fini', shown: false }, { id: 'aside', shown: true }] },
    { id: 'u-malo', display_name: 'Malo', avatar_color: '#1F4D45', tastes: [], daily_minutes: 10, days_goal: 4, share_library: true },
  ],
  works: [
    { id: 'w1', title: 'Dune', author: 'Frank Herbert', genre: 'SF', ol_work_id: 'OL893415W' },
    { id: 'w2', title: 'Fahrenheit 451', author: 'Ray Bradbury', genre: 'SF', ol_work_id: null },
    { id: 'w3', title: 'Don’t Make Me Think', author: 'Steve Krug', genre: 'Design', ol_work_id: null },
    { id: 'w4', title: 'L’Étranger', author: 'Albert Camus', genre: 'Roman', ol_work_id: null },
    { id: 'w5', title: 'Le Petit Prince', author: 'Antoine de Saint-Exupéry', genre: 'Roman', ol_work_id: null },
    { id: 'w6', title: 'Sapiens', author: 'Yuval Noah Harari', genre: 'Essai', ol_work_id: null },
    { id: 'w7', title: 'Le Nom du vent', author: 'Patrick Rothfuss', genre: 'Fantasy', ol_work_id: null },
  ],
  editions: [
    { id: 'e1', work_id: 'w1', pages: 830, format: 'poche', publisher: 'Pocket', cover_url: null, isbn13: null },
    { id: 'e2', work_id: 'w2', pages: 235, format: 'poche', publisher: 'Folio', cover_url: null, isbn13: null },
    { id: 'e3', work_id: 'w3', pages: 200, format: 'broche', publisher: 'New Riders', cover_url: null, isbn13: null },
  ],
  // Modération : localStorage['mock.notice'] = '1' pour un avis non lu à l'ouverture.
  reports: [],
  moderation_notices: globalThis.localStorage?.getItem('mock.notice') === '1'
    ? [{ id: 'n1', user_id: ME, role: 'author', title: 'Un de tes contenus a été retiré', body: 'Le 14 décembre 2026, ton message « test » a été supprimé.\n\nMotif : spam.', created_at: new Date().toISOString(), read_at: null }]
    : [],
  user_books: [], private_notes: [], reading_sessions: [], signet_ledger: [], cheers: [], trinket_variants: [], circle_plans: [], circle_plan_rsvps: [],
  circles: [{ id: 'c1', name: 'Les Lents Lecteurs', invite_code: 'K7M2QX9A', weekly_goal_pages: 250, created_by: 'u-ines' }],
  circle_members: [
    { circle_id: 'c1', user_id: ME, role: 'member', seat: null }, { circle_id: 'c1', user_id: 'u-ines', role: 'owner', seat: 3 }, { circle_id: 'c1', user_id: 'u-malo', role: 'member', seat: null },
  ],
  circle_messages: [
    { id: 1, circle_id: 'c1', user_id: 'u-ines', body: 'Session ce soir 21h, qui vient ?', created_at: ago(0.3) },
    { id: 2, circle_id: 'c1', user_id: 'u-malo', body: 'Présent, mais je lis au lit.', created_at: ago(0.2) },
  ],
}
const ub = (work_id: string, edition_id: string | null, status: string, page: number, total: number | null, extra: Row = {}) =>
  db.user_books.push({ id: uid(), user_id: ME, work_id, edition_id, status, total_pages: total, page, rating: null, added_at: ago(10 - db.user_books.length), started_at: null, closed_at: status === 'fini' || status === 'abandon' ? ago(3) : null, ...extra })
ub('w1', 'e1', 'cours', 215, 830); ub('w2', 'e2', 'cours', 100, 235); ub('w3', 'e3', 'lire', 0, 200); ub('w4', null, 'fini', 185, 185, { rating: 4 })
ub('w5', null, 'fini', 95, 95, { rating: 5 }); ub('w6', null, 'pause', 140, 500); ub('w7', null, 'abandon', 90, 790)
for (const [n, m, p] of [[9, 22, 25], [8, 12, 13], [6, 15, 18], [5, 25, 30], [3, 10, 11], [1, 18, 21]] as const)
  db.reading_sessions.push({ id: uid(), user_id: ME, user_book_id: db.user_books[0].id, day: day(n), minutes: m, pages_read: p, circle_id: null, created_at: ago(n) })
// mock.streak : N semaines tenues (4 jours) avant la semaine en cours, pour essayer la série et ses paliers.
for (let w = 1, sinceMon = (new Date().getDay() + 6) % 7; w <= Number(globalThis.localStorage?.getItem('mock.streak') ?? 0); w++)
  for (let i = 0; i < 4; i++) db.reading_sessions.push({ id: uid(), user_id: ME, user_book_id: db.user_books[0].id, day: day(sinceMon + 7 * w - i), minutes: 12, pages_read: 10, circle_id: null, created_at: ago(sinceMon + 7 * w - i) })
db.signet_ledger.push({ id: 1, user_id: ME, key: 'seed', delta: Number(globalThis.localStorage?.getItem('mock.seed') ?? 140) }) // mock.seed : solde de départ pour les essais de la boutique
if (globalThis.localStorage?.getItem('mock.best')) db.signet_ledger.push({ id: 2, user_id: ME, key: `streak:2026-01-05:${globalThis.localStorage.getItem('mock.best')}`, delta: 1 }) // mock.best : palier de série déjà atteint (variantes rares)

// Assez de livres pour remplir une étagère sur plusieurs planches.
for (let i = 0; i < 26; i++) {
  db.works.push({ id: 'wx' + i, title: `Livre de test numéro ${i + 1}`, author: 'Auteur ' + i, genre: i % 2 ? 'Polar' : 'Fantasy', ol_work_id: null })
  ub('wx' + i, null, 'fini', 200 + i * 20, 200 + i * 20, { genres: [i % 2 ? 'Polar' : 'Fantasy'] })
}
// Un livre d'un ami qui partage sa bibliothèque : la vraie base le renvoie aussi, il ne doit jamais apparaître chez ME.
db.works.push({ id: 'w-ami', title: 'Livre de l’ami', author: 'Autre Auteur', genre: 'Roman', ol_work_id: null })
db.user_books.push({ id: 'ub-ami', user_id: 'u-ines', work_id: 'w-ami', edition_id: null, status: 'cours', total_pages: 300, page: 50, rating: null, added_at: ago(1), started_at: null, closed_at: null, spine_color: '#FFDD3C', shelves: [] })
for (const [i, t, st, col] of [[1, 'Le Trône de fer', 'fini', '#8B1E1E'], [2, 'Le Donjon rouge', 'fini', '#4A2C5E'], [3, 'La Bataille des rois', 'cours', '#C9C9C9'], [4, 'Un livre caché', 'fini', null]] as const) {
  db.works.push({ id: 'w-got' + i, title: t, author: 'George R. R. Martin', genre: 'Fantasy', ol_work_id: null })
  db.user_books.push({ id: 'ub-got' + i, user_id: 'u-ines', work_id: 'w-got' + i, edition_id: null, status: st, total_pages: 600, page: st === 'fini' ? 600 : 120, rating: st === 'fini' ? 4 : null, added_at: ago(2 + i), started_at: null, closed_at: null, spine_color: col, shelves: i < 4 ? ['c-saga'] : [] })
}
// Comme la vraie base (règle user_books_select + shelf_visible) : un livre d'ami seulement s'il est sur une étagère montrée.
const shelfVisible = (r: Row) => {
  const lay = db.profiles.find((p) => p.id === r.user_id)?.shelf_layout as Row[] | null | undefined
  if (!lay) return true
  const key = r.status === 'pause' || r.status === 'abandon' ? 'aside' : r.status
  if (!lay.some((e) => e.id === key)) return true
  return lay.some((e) => e.shown !== false && (e.id === key || (r.shelves ?? []).includes(e.id)))
}
Object.defineProperty(db, 'owned_items', { get: () => db.signet_ledger.filter((r) => String(r.key).startsWith('buy:')).map((r) => ({ user_id: ME, item_id: String(r.key).slice(4) })) })
Object.defineProperty(db, 'signet_balance', { get: () => [{ user_id: ME, signets: db.signet_ledger.reduce((a, r) => a + r.delta, 0) }] })
let seq = 100
const withJoins = (table: string, r: Row) => {
  if (table !== 'user_books') return r
  return { ...r, progress: r.total_pages ? Math.min(r.page / r.total_pages, 1) : null, work: db.works.find((w) => w.id === r.work_id), edition: db.editions.find((e) => e.id === r.edition_id) ?? null }
}
const err = (message: string, code?: string) => ({ message, code })

class Q {
  f: ((r: Row) => boolean)[] = []; op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'; val: any; ord?: [string, boolean]; lim?: number; one: 'single' | 'maybe' | null = null
  constructor(public t: string) {}
  select() { return this } order(c: string, o?: { ascending?: boolean }) { this.ord = [c, o?.ascending !== false]; return this } limit(n: number) { this.lim = n; return this }
  eq(c: string, v: any) { this.f.push((r) => r[c] === v); return this } is(c: string, v: any) { this.f.push((r) => (r[c] ?? null) === v); return this }
  in(c: string, v: any[]) { this.f.push((r) => v.includes(r[c])); return this } gte(c: string, v: any) { this.f.push((r) => r[c] >= v); return this }
  ilike(c: string, v: string) { const x = v.replace(/\\/g, '').toLowerCase(); this.f.push((r) => String(r[c]).toLowerCase() === x); return this }
  insert(v: any) { this.op = 'insert'; this.val = v; return this } update(v: any) { this.op = 'update'; this.val = v; return this }
  upsert(v: any) { this.op = 'upsert'; this.val = v; return this } delete() { this.op = 'delete'; return this }
  single() { this.one = 'single'; return this } maybeSingle() { this.one = 'maybe'; return this }
  then(res: (v: any) => any, rej?: (e: any) => any) { return Promise.resolve().then(() => this.run()).then(res, rej) }
  run() {
    const rows = db[this.t]; const mine = () => rows.filter((r) => this.f.every((f) => f(r)))
    let out: Row[] = []
    if (this.op === 'insert' || this.op === 'upsert') {
      const arr = Array.isArray(this.val) ? this.val : [this.val]
      for (const v of arr) {
        const row: Row = { id: this.t === 'circle_messages' || this.t === 'signet_ledger' ? ++seq : uid(), created_at: new Date().toISOString(), added_at: new Date().toISOString(), ...v }
        if (this.t === 'signet_ledger' && rows.some((r) => r.user_id === row.user_id && r.key === row.key)) return { data: null, error: err('duplicate', '23505') }
        if (this.t === 'user_books') {
          if (rows.some((r) => r.user_id === row.user_id && r.work_id === row.work_id)) return { data: null, error: err('duplicate', '23505') }
          row.page = row.page ?? 0; row.rating = null; row.started_at = null; row.closed_at = row.status === 'fini' || row.status === 'abandon' ? new Date().toISOString() : null
        }
        if (this.t === 'private_notes') { const i = rows.findIndex((r) => r.user_book_id === row.user_book_id); if (i >= 0) rows.splice(i, 1) }
        if (this.t === 'works') row.ol_work_id = row.ol_work_id ?? null
        rows.push(row); out.push(row)
        if (this.t === 'circle_messages') setTimeout(() => listeners.forEach((l) => l(row)), 10)
      }
    } else if (this.op === 'update') {
      out = mine()
      for (const r of out) {
        const was = r.status; Object.assign(r, this.val)
        if (this.t === 'user_books') {
          const tot = r.total_pages ?? db.editions.find((e) => e.id === r.edition_id)?.pages ?? null
          if (tot && r.page > tot) r.page = tot
          if (r.status === 'fini' && tot) r.page = tot
          if (r.status === 'fini' || r.status === 'abandon') { if (was !== r.status) r.closed_at = new Date().toISOString() } else r.closed_at = null
        }
      }
    } else if (this.op === 'delete') { out = mine(); for (const r of out) rows.splice(rows.indexOf(r), 1) } else out = mine()
    if (this.op === 'select' && this.t === 'user_books') out = out.filter((r) => r.user_id === ME || shelfVisible(r))
    if (this.ord) { const [c, asc] = this.ord; out = [...out].sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1)) }
    if (this.lim) out = out.slice(0, this.lim)
    const data = out.map((r) => withJoins(this.t, r))
    if (this.one === 'single') return data.length ? { data: data[0], error: null } : { data: null, error: err('no rows') }
    if (this.one === 'maybe') return { data: data[0] ?? null, error: null }
    return { data, error: null }
  }
}

const listeners: ((r: Row) => void)[] = []
const deleteListeners: ((r: Row) => void)[] = [] // suppressions de messages (modération)
// CGU : acceptées d'office (les anciens parcours n'ont pas à les cocher) ; localStorage['mock.terms'] = '0' pour voir la demande d'accord.
const user: any = { id: ME, email: 'romain@exemple.fr', user_metadata: globalThis.localStorage?.getItem('mock.terms') === '0' ? {} : { terms_version: TERMS_VERSION },
  app_metadata: globalThis.localStorage?.getItem('mock.admin') === '1' ? { is_admin: true } : {} } // éditeur : localStorage['mock.admin'] = '1'
let session: any = { user, access_token: 'mock' }
let authCb: ((e: string, s: any) => void) | null = null

const presenceMe = new Map<string, Row>(), presenceSubs: (() => void)[] = []
// Pour les parcours de test : lire la fausse base depuis la page.
;(globalThis as { __mockdb?: unknown }).__mockdb = db
export const supabase = {
  from: (t: string) => new Q(t),
  rpc: async (fn: string, a: Row) => {
    if (fn === 'report_content') {
      if (!['haine', 'sexuel', 'violence', 'vie_privee', 'droit_auteur', 'spam', 'autre'].includes(a.p_reason)) return { data: null, error: err('motif_inconnu') }
      const own = a.p_kind === 'message' ? db.circle_messages.find((m) => String(m.id) === a.p_target)?.user_id === ME : a.p_target === ME
      if (own) return { data: null, error: err('pas_le_tien') }
      const r = { id: uid(), reporter_id: ME, kind: a.p_kind, target_id: a.p_target, reason: a.p_reason, details: a.p_details, status: 'open', created_at: new Date().toISOString(), snapshot: {} }
      db.reports.push(r); localStorage.setItem('mock.lastReport', JSON.stringify(r)); return { data: r.id, error: null }
    }
    if (fn === 'mark_notice_read') { const n = db.moderation_notices.find((x) => x.id === a.p_notice); if (n) n.read_at = new Date().toISOString(); return { data: null, error: null } }
    if (fn === 'create_circle') { const c = { id: uid(), name: a.p_name, invite_code: 'ABCD2345', weekly_goal_pages: 250, created_by: ME }; db.circles.push(c); db.circle_members.push({ circle_id: c.id, user_id: ME, role: 'owner' }); return { data: c, error: null } }
    if (fn === 'join_circle') { const c = db.circles.find((x) => x.invite_code === String(a.p_code).toUpperCase()); return c ? { data: c, error: null } : { data: null, error: err('code_invalide') } }
    if (fn === 'rotate_invite') { return { data: 'NEWCODE9', error: null } }
    if (fn === 'circle_week_stats') {
      const w = a.p_week
      return { data: db.circle_members.filter((m) => m.circle_id === a.p_circle).map((m) => { const p = db.profiles.find((x) => x.id === m.user_id)!; const ss = db.reading_sessions.filter((s) => s.user_id === m.user_id && s.day >= w); const fake = m.user_id === ME ? 0 : m.user_id === 'u-ines' ? 62 : 35
        return { user_id: m.user_id, display_name: p.display_name, pages: ss.reduce((x, s) => x + s.pages_read, 0) + fake, minutes: ss.reduce((x, s) => x + s.minutes, 0) + fake, days: new Set(ss.map((s) => s.day)).size + (fake ? 3 : 0) } }), error: null }
    }
    if (fn === 'buy_item') {
      const prices: Record<string, number> = { 'shelf-noyer': 120, 'obj-plante': 80, 'scene-etoiles': 150, 'acc-menthe': 100, 'obj-chat': 150 }
      const bal = db.signet_ledger.reduce((x, r) => x + r.delta, 0), pr = prices[a.p_item] ?? itemById(a.p_item)?.price ?? 100
      if (bal < pr) return { data: null, error: err('Pas assez de signets') }
      let key = 'buy:' + a.p_item
      if (db.signet_ledger.some((r) => r.key === key)) { // même règle que la base : jusqu'à 3 exemplaires d'un objet
        if (!String(a.p_item).startsWith('obj-')) return { data: null, error: err('Tu as déjà cet article') }
        const n = [2, 3].find((k) => !db.signet_ledger.some((r) => r.key === `${key}#${k}`))
        if (!n) return { data: null, error: err('Tu as déjà 3 exemplaires de cet objet') }
        key = `${key}#${n}`
      }
      db.signet_ledger.push({ id: ++seq, user_id: ME, key, delta: -pr }); return { data: bal - pr, error: null }
    }
    if (fn === 'set_variant') {
      const item = String(a.p_copy).split('#')[0]
      const v = (VARIANTS[item] ?? []).find((x) => x.id === a.p_variant)
      if (!v) return { data: null, error: err('Variante inconnue') }
      if (!db.signet_ledger.some((r) => r.key === 'buy:' + a.p_copy)) return { data: null, error: err('Exemplaire pas encore acheté') }
      if (v.weeks > bestStreakReward(db.signet_ledger.map((r) => String(r.key)))) return { data: null, error: err(`Variante rare : il faut une série de ${v.weeks} semaines`) }
      db.trinket_variants = db.trinket_variants.filter((r) => r.copy_id !== a.p_copy)
      db.trinket_variants.push({ user_id: ME, copy_id: a.p_copy, variant: a.p_variant })
      return { data: a.p_variant, error: null }
    }
    if (fn === 'equip_item') { const p = db.profiles[0]; p.equipped = { ...p.equipped, [String(a.p_item).split('-')[0]]: a.p_item }; return { data: p.equipped, error: null } }
    if (fn === 'set_work_synopsis') {
      const w = db.works.find((x) => x.id === a.p_work)
      if (!w) return { data: null, error: err('œuvre inconnue') }
      if (!w.synopsis) w.synopsis = String(a.p_text)
      return { data: w.synopsis, error: null }
    }
    if (fn === 'choose_seat') {
      if (a.p_seat !== null && (a.p_seat < 0 || a.p_seat > 11)) return { data: null, error: err('siege_inconnu') }
      if (a.p_seat !== null && db.circle_members.some((m) => m.circle_id === a.p_circle && m.seat === a.p_seat && m.user_id !== ME)) return { data: null, error: err('siege_pris') }
      const me = db.circle_members.find((m) => m.circle_id === a.p_circle && m.user_id === ME)
      if (!me) return { data: null, error: err('pas_membre') }
      me.seat = a.p_seat; return { data: a.p_seat, error: null }
    }
    if (fn === 'circle_events') {
      // localStorage['mock.noevents'] = '1' : fonction absente (PGRST202), pour vérifier le repli sur l'ancien fil.
      if (globalThis.localStorage?.getItem('mock.noevents') === '1') return { data: null, error: { ...err('Could not find the function'), code: 'PGRST202' } }
      const h = (x: number) => new Date(Date.now() - x * 3600e3).toISOString()
      const e = (id: string, kind: string, user_id: string, display_name: string, at: string, work_title: string | null, extra: Record<string, unknown> = {}) =>
        ({ id, kind, user_id, display_name, user_book_id: work_title ? 'b-' + id : null, work_title, at, n: null, minutes: null, with_circle: false, cheer_count: 0, cheered_by_me: false, ...extra })
      return { data: [
        e('e1', 'lecture', 'u-ines', 'Inès', h(2), 'Maus', { n: 34, minutes: 40, with_circle: true }),
        e('e2', 'fini', 'u-malo', 'Malo', h(5), '7 lettres', { cheer_count: 2 }),
        e('e3', 'serie', 'u-malo', 'Malo', h(26), null, { n: 4 }),
        e('e4', 'ajout', 'u-kagu', 'Kagurugi', h(40), 'Dune'),
        e('e5', 'ajout', 'u-kagu', 'Kagurugi', h(40.5), 'Ça'),
        e('e6', 'ajout', 'u-kagu', 'Kagurugi', h(41), 'Après'),
        e('e7', 'ajout', 'u-kagu', 'Kagurugi', h(41.2), 'Persepolis'),
        e('e8', 'debut', 'u-ines', 'Inès', h(24 * 3), 'Maus'),
        e('e9', 'missions', ME, 'Moi', h(24 * 6), null),
        e('e10', 'abandon', 'u-ines', 'Inès', h(24 * 30), 'Ulysse'),
        e('e11', 'lecture', 'u-malo', 'Malo', h(24 * 45), null, { minutes: 25 }),
      ], error: null }
    }
    if (fn === 'circle_feed') {
      // localStorage['mock.shelf'] = '0' : étagère vide (seulement « Maus »).
      const more = globalThis.localStorage?.getItem('mock.shelf') === '0' ? [] : ([
        ['Malo', 'u-malo', 'L’Étranger', 'fini'], ['Inès', 'u-ines', 'Ça', 'abandon'], ['Malo', 'u-malo', 'Dune', 'fini'], ['Inès', 'u-ines', 'Persepolis', 'fini'],
        ['Malo', 'u-malo', 'Les Misérables', 'abandon'], ['Inès', 'u-ines', 'Le Petit Prince', 'fini'], ['Malo', 'u-malo', 'Fondation', 'fini'], ['Inès', 'u-ines', 'Kafka sur le rivage', 'fini'],
        ['Malo', 'u-malo', 'La Horde du Contrevent', 'fini'], ['Inès', 'u-ines', 'Chanson douce', 'fini'], ['Malo', 'u-malo', 'Le Nom de la rose', 'fini'], ['Inès', 'u-ines', 'Sapiens', 'fini'],
      ] as const).map(([n, id, t, st], i) => ({ user_book_id: 'x' + (i + 2), user_id: id, display_name: n, work_title: t, status: st, closed_at: ago(1 + i), cheer_count: 0, cheered_by_me: false }))
      return { data: [{ user_book_id: 'x1', user_id: 'u-ines', display_name: 'Inès', work_title: 'Maus', status: 'fini', closed_at: ago(0.2), cheer_count: 2, cheered_by_me: false }, ...more], error: null }
    }
    return { data: null, error: err('rpc inconnue ' + fn) }
  },
  auth: {
    getSession: async () => ({ data: { session: localStorage.getItem('mock-out') ? null : session } }),
    onAuthStateChange: (cb: (e: string, s: any) => void) => { authCb = cb; return { data: { subscription: { unsubscribe() {} } } } },
    signInWithOtp: async () => ({ error: null }),
    verifyOtp: async () => { localStorage.removeItem('mock-out'); authCb?.('SIGNED_IN', session); return { error: null } },
    updateUser: async ({ data }: { data?: Row }) => {
      session = { ...session, user: { ...session.user, user_metadata: { ...session.user.user_metadata, ...data } } }
      authCb?.('USER_UPDATED', session); return { data: { user: session.user }, error: null }
    },
    signOut: async () => { localStorage.setItem('mock-out', '1'); authCb?.('SIGNED_OUT', null) },
  },
  // Présence : localStorage['mock.readers'] = ids des amis « en train de lire » (ex. '["u-ines"]') ; track() ajoute soi.
  channel: (topic: string) => {
    const syncs: (() => void)[] = []
    const fire = () => syncs.forEach((f) => f())
    const ch: any = {
      on: (t: string, cfg: any, cb: (p: any) => void) => {
        if (cfg?.table === 'circle_messages' && cfg.event === 'INSERT') listeners.push((r) => cb({ new: r }))
        if (cfg?.table === 'circle_messages' && cfg.event === 'DELETE') deleteListeners.push((r) => cb({ old: r }))
        if (t === 'presence') { syncs.push(() => cb({})); presenceSubs.push(fire) }
        return ch
      },
      subscribe: (cb?: (s: string) => void) => { cb?.('SUBSCRIBED'); setTimeout(fire, 0); return ch },
      track: async (meta: Row) => { presenceMe.set(topic, meta); presenceSubs.forEach((f) => f()) },
      untrack: async () => { presenceMe.delete(topic); presenceSubs.forEach((f) => f()) },
      presenceState: () => {
        const ids: string[] = JSON.parse(globalThis.localStorage?.getItem('mock.readers') ?? '[]')
        const st: Record<string, Row[]> = {}
        for (const id of ids) { const p = db.profiles.find((x) => x.id === id); if (p) st[id] = [{ name: p.display_name, color: p.avatar_color, url: null }] }
        const me = presenceMe.get(topic); if (me) st[ME] = [me]
        return st
      },
    }
    return ch
  },
  removeChannel: async () => {},
  functions: {
    // Recherche hors ligne : deux notices au format de la fonction serveur.
    invoke: async (name: string, { body }: { body: Row }) => name === 'moderation'
      ? body.action === 'list'
        ? { data: { open: db.reports.filter((r) => r.status === 'open').map((r) => ({ ...r, target_user: 'u-ines', snapshot: { body: db.circle_messages.find((m) => String(m.id) === r.target_id)?.body ?? '', circle: 'Les Lents Lecteurs' }, current: db.circle_messages.find((m) => String(m.id) === r.target_id)?.body ?? null })), done: db.reports.filter((r) => r.status !== 'open'), people: { 'u-ines': { name: 'Inès', email: 'ines@exemple.fr', banned: false }, [ME]: { name: 'Romain', email: 'romain@exemple.fr', banned: false } } }, error: null }
        : (() => { const r = db.reports.find((x) => x.id === body.report)!; r.status = body.decision === 'remove' ? 'removed' : 'kept'; r.decision_reason = body.reason; r.handled_at = new Date().toISOString()
            if (body.decision === 'remove') { db.circle_messages = db.circle_messages.filter((m) => String(m.id) !== r.target_id); deleteListeners.forEach((f) => f({ id: Number(r.target_id) })) }
            db.moderation_notices.push({ id: uid(), user_id: ME, role: 'reporter', title: 'Suite donnée à ton signalement', body: String(body.reason), created_at: new Date().toISOString(), read_at: null })
            return { data: { ok: true, closed: 1, suspended: false, mail: null }, error: null } })()
      : name === 'account'
      ? body.action === 'export'
        ? { data: { format: 'Pagaille, copie des données personnelles', account: { id: ME, email: user.email }, profile: db.profiles.find((p) => p.id === ME), books: db.user_books.filter((b) => b.user_id === ME) }, error: null }
        : body.action === 'delete' && body.confirm === 'SUPPRIMER'
          ? (localStorage.setItem('mock.deleted', '1'), { data: { deleted: true, images: 0 }, error: null })
          : { data: null, error: { message: 'confirmation manquante' } }
      : body.ol
      ? { data: body.ol === 'search' ? { docs: [] } : { entries: [] }, error: null }
      : body.synopsis
      ? { data: { synopsis: /fahrenheit|dune|corne/i.test(String(body.title)) ? '<p>Dans un futur où les pompiers brûlent les livres, Montag commence à douter de sa mission.</p><p>Un roman sur la mémoire, la censure et le goût de lire.</p>' : null }, error: null }
      : {
      data: {
        google: [],
        bnf: String(body.q ?? body.title ?? '').toLowerCase().includes('corne') || body.isbn
          ? [{ id: 'bnf-1', volumeInfo: { title: 'Cornes', authors: ['Joe Hill'], publisher: "J'ai lu", pageCount: 510, industryIdentifiers: [{ type: 'ISBN_13', identifier: '9782290054345' }], language: 'fr', source: 'bnf', format: 'poche', description: '<p>Un matin, Ig Perrish se réveille avec des cornes sur le front : il découvre que chacun lui avoue ses pensées les plus sombres.</p>' } },
             { id: 'bnf-2', volumeInfo: { title: 'Cornes', authors: ['Joe Hill'], publisher: 'J.-C. Lattès', pageCount: 414, industryIdentifiers: [{ type: 'ISBN_13', identifier: '9782709629058' }], language: 'fr', source: 'bnf', format: 'broche' } }]
          : [],
        errors: [],
      },
      error: null,
    },
  },
  storage: {
    from: (_b: string) => ({
      upload: async () => ({ data: {}, error: null }),
      getPublicUrl: (path: string) => ({ data: { publicUrl: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="90"><rect width="60" height="90" fill="#7A2333"/></svg>') + '#' + path } }),
      remove: async () => ({ data: [], error: null }),
    }),
  },
}
