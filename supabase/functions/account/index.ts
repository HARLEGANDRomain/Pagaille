/* Fonction serveur « account » : droits RGPD.
   - { action: 'export' }  : copie de toutes les données de la personne connectée (JSON).
   - { action: 'delete', confirm: 'SUPPRIMER' } : suppression définitive du compte de la personne connectée.
   - { action: 'purge' } + en-tête x-cron-secret : tâche quotidienne (pg_cron) des comptes inactifs depuis 2 ans
     (secret « pagaille_cron_secret » du coffre-fort Vault, vérifié par la fonction SQL cron_secret_ok).
   Déployée sans vérification JWT par la passerelle, parce que la tâche quotidienne n'a pas de jeton :
   chaque action vérifie elle-même qui appelle (jeton de session vérifié par Supabase Auth, ou secret de la tâche). */
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? ''
const MAIL_FROM = Deno.env.get('MAIL_FROM') ?? '' // ex. « Pagaille <bonjour@mondomaine.fr> »
const APP_URL = Deno.env.get('APP_URL') ?? 'https://harlegandromain.github.io/Pagaille/'
const BUCKETS = ['avatars', 'covers']

/** Personne connectée, d'après son jeton (vérifié par Supabase Auth, pas seulement décodé). */
async function caller(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data, error } = await db.auth.getUser(token)
  return error || !data.user ? null : data.user
}

async function rows(table: string, column: string, id: string, select = '*') {
  const { data, error } = await db.from(table).select(select).eq(column, id)
  if (error) throw new Error(`${table}: ${error.message}`)
  return data ?? []
}

/** Fichiers de la personne dans le stockage : <bucket>/<uid>/… */
async function files(uid: string): Promise<{ bucket: string; path: string }[]> {
  const out: { bucket: string; path: string }[] = []
  for (const bucket of BUCKETS) {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await db.storage.from(bucket).list(uid, { limit: 1000, offset })
      if (error) throw new Error(`stockage ${bucket}: ${error.message}`)
      out.push(...(data ?? []).filter((f) => f.id).map((f) => ({ bucket, path: `${uid}/${f.name}` })))
      if (!data || data.length < 1000) break
    }
  }
  return out
}

async function exportData(uid: string, email: string | undefined, meta: Record<string, unknown>, created: string) {
  const [profile, books, notes, sessions, ledger, variants, memberships, messages, plans, rsvps, cheers, buddyNotes, store] = await Promise.all([
    rows('profiles', 'id', uid),
    rows('user_books', 'user_id', uid, '*, work:works(title, author, synopsis), edition:editions(title, publisher, format, pages, isbn13, language, published_year)'),
    rows('private_notes', 'user_id', uid),
    rows('reading_sessions', 'user_id', uid),
    rows('signet_ledger', 'user_id', uid),
    rows('trinket_variants', 'user_id', uid),
    rows('circle_members', 'user_id', uid, 'role, joined_at, seat, circle:circles(name, created_at)'),
    rows('circle_messages', 'user_id', uid, 'body, created_at, circle:circles(name)'),
    rows('circle_plans', 'created_by', uid, 'starts_at, minutes, note, created_at, circle:circles(name)'),
    rows('circle_plan_rsvps', 'user_id', uid),
    rows('cheers', 'user_id', uid),
    rows('buddy_notes', 'user_id', uid),
    files(uid),
  ])
  const publicUrl = (f: { bucket: string; path: string }) => db.storage.from(f.bucket).getPublicUrl(f.path).data.publicUrl
  return {
    format: 'Pagaille, copie des données personnelles',
    exported_at: new Date().toISOString(),
    account: { id: uid, email, created_at: created, terms: { version: meta.terms_version ?? null, accepted_at: meta.terms_accepted_at ?? null } },
    profile: profile[0] ?? null,
    books, private_notes: notes, reading_sessions: sessions, signets: ledger, trinket_variants: variants,
    circles: memberships, messages, plans, plan_answers: rsvps, cheers_given: cheers, buddy_notes: buddyNotes,
    images: store.map((f) => ({ bucket: f.bucket, path: f.path, url: publicUrl(f) })),
  }
}

/** Supprime le compte : d'abord ses images (le stockage ne suit pas les cascades), puis le compte.
    La base fait le reste : données en cascade, cercles transmis au plus ancien membre ou supprimés s'ils restent vides. */
async function deleteAccount(uid: string) {
  const list = await files(uid)
  for (const bucket of BUCKETS) {
    const paths = list.filter((f) => f.bucket === bucket).map((f) => f.path)
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await db.storage.from(bucket).remove(paths.slice(i, i + 100))
      if (error) throw new Error(`stockage ${bucket}: ${error.message}`)
    }
  }
  const { error } = await db.auth.admin.deleteUser(uid)
  if (error) throw new Error(`compte: ${error.message}`)
  return { images: list.length }
}

const fmtDate = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })

async function sendWarning(email: string, deleteAfter: Date) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: MAIL_FROM, to: [email], subject: 'Ton compte Pagaille va être supprimé',
      text: `Bonjour,\n\nTu ne t’es pas servi de Pagaille depuis près de deux ans. Comme l’annonce notre politique de confidentialité, ton compte et toutes ses données (bibliothèque, lectures, notes, messages, photos) seront supprimés le ${fmtDate(deleteAfter)}.\n\nPour le garder, il suffit de te connecter avant cette date : ${APP_URL}\nTu peux aussi y télécharger une copie de tes données (Profil, « Tes données »).\n\nSi tu ne fais rien, la suppression se fera automatiquement. Questions : réponds à cet e-mail.\n\nPagaille`,
    }),
  })
  if (!r.ok) throw new Error(`envoi ${r.status}`)
}

/** Tâche quotidienne. Sans service d'e-mail configuré, personne n'est prévenu, donc personne n'est supprimé. */
async function purge() {
  const { data, error } = await db.rpc('inactivity_report')
  if (error) throw new Error(error.message)
  const report = (data ?? []) as { user_id: string; email: string | null; last_active: string; action: string | null }[]
  const out = { warned: 0, deleted: 0, not_warned_no_mail: 0, errors: [] as string[] }
  for (const u of report) {
    try {
      if (u.action === 'delete') { await deleteAccount(u.user_id); out.deleted++ }
      else if (u.action === 'warn') {
        if (!RESEND_KEY || !MAIL_FROM || !u.email) { out.not_warned_no_mail++; continue }
        const last = new Date(u.last_active)
        const deleteAfter = new Date(Math.max(Date.now() + 30 * 864e5, last.getTime() + 730 * 864e5))
        await sendWarning(u.email, deleteAfter)
        const { error } = await db.from('account_inactivity_notices').upsert({ user_id: u.user_id, warned_at: new Date().toISOString(), delete_after: deleteAfter.toISOString() })
        if (error) throw new Error(error.message)
        out.warned++
      }
    } catch (e) { out.errors.push(`${u.user_id.slice(0, 8)}: ${String(e)}`) }
  }
  // Signalements traités et avis lus : gardés 1 an.
  const { error: cleanErr } = await db.rpc('cleanup_moderation')
  if (cleanErr) out.errors.push(`moderation: ${cleanErr.message}`)
  return out
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'méthode non permise' }, 405)
  let body: { action?: string; confirm?: string }
  try { body = await req.json() } catch { return json({ error: 'requête invalide' }, 400) }

  try {
    if (body.action === 'purge') {
      // Le secret vit dans le coffre-fort de la base (Vault) : la tâche pg_cron l'y lit, on le compare ici.
      const given = req.headers.get('x-cron-secret') ?? ''
      const { data: good } = given ? await db.rpc('cron_secret_ok', { p_secret: given }) : { data: false }
      if (good !== true) return json({ error: 'refusé' }, 403)
      return json(await purge())
    }
    const user = await caller(req)
    if (!user) return json({ error: 'connexion requise' }, 401)
    if (body.action === 'export') return json(await exportData(user.id, user.email, user.user_metadata ?? {}, user.created_at))
    if (body.action === 'delete') {
      if (body.confirm !== 'SUPPRIMER') return json({ error: 'confirmation manquante' }, 400)
      return json({ deleted: true, ...(await deleteAccount(user.id)) })
    }
    return json({ error: 'action inconnue' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: String(e) }, 500)
  }
})
