/* Fonction serveur « moderation » : réservée à l'éditeur (app_metadata.is_admin = true, posé à la main dans la base).
   - { action: 'list' } : signalements ouverts + 30 derniers traités, avec le contenu actuel et les personnes concernées.
   - { action: 'decide', report: id, decision: 'remove' | 'keep', reason: texte, suspend?: bool } :
       retire le contenu (message supprimé, prénom et photo remplacés, nom de cercle remplacé, mot de lecture prévue effacé),
       suspend le compte si demandé, clôt tous les signalements ouverts sur ce même contenu,
       et envoie les avis dans l'appli : exposé des motifs à l'auteur (DSA, art. 17), suite donnée à chaque signaleur (art. 16).
   Déployée sans vérification JWT par la passerelle : le jeton est vérifié ici par Supabase Auth, puis le rôle d'éditeur. */
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const CONTACT = 'rharlegand@gmail.com'

export const REASONS: Record<string, string> = {
  haine: 'haine, harcèlement ou insulte',
  sexuel: 'contenu à caractère sexuel',
  violence: 'violence ou menace',
  vie_privee: 'atteinte à la vie privée',
  droit_auteur: 'atteinte au droit d’auteur',
  spam: 'spam ou arnaque',
  autre: 'autre contenu illicite ou contraire aux règles',
}
const RULE: Record<string, string> = {
  message: 'article 3 (Cercles et discussion)',
  plan: 'article 3 (Cercles et discussion)',
  circle: 'article 3 (Cercles et discussion)',
  profile: 'articles 2 et 4 (Accès et compte, Vos contenus)',
}

type Report = {
  id: string; created_at: string; reporter_id: string | null; kind: 'message' | 'profile' | 'circle' | 'plan'; target_id: string
  target_user: string | null; circle_id: string | null; reason: string; details: string | null; snapshot: Record<string, string | null>
  status: string; decision_reason: string | null; handled_at: string | null
}

const day = (s: string) => new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
const cut = (s: string | null | undefined, n = 80) => { const t = (s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }

/** Ce qui a été signalé, en une phrase (« ton message « … » dans le cercle « … » »). */
function what(r: Report, you: boolean): string {
  const s = r.snapshot
  if (r.kind === 'message') return `${you ? 'ton' : 'le'} message « ${cut(s.body)} » dans le cercle « ${s.circle ?? ''} »`
  if (r.kind === 'plan') return `${you ? 'ton' : 'le'} mot de lecture prévue « ${cut(s.note)} » dans le cercle « ${s.circle ?? ''} »`
  if (r.kind === 'circle') return `le nom du cercle « ${cut(s.name)} »`
  return `${you ? 'ton' : 'le'} profil (prénom « ${cut(s.display_name)} »${s.avatar_url ? ' et photo' : ''})`
}

async function admin(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user || data.user.app_metadata?.is_admin !== true) return null
  return data.user
}

async function people(ids: string[]) {
  const uniq = [...new Set(ids.filter(Boolean))]
  const out: Record<string, { name: string | null; email: string | null; banned: boolean }> = {}
  if (!uniq.length) return out
  const { data } = await db.from('profiles').select('id, display_name').in('id', uniq)
  for (const id of uniq) {
    const { data: u } = await db.auth.admin.getUserById(id)
    const banned = !!u?.user?.banned_until && new Date(u.user.banned_until) > new Date()
    out[id] = { name: data?.find((p) => p.id === id)?.display_name ?? null, email: u?.user?.email ?? null, banned }
  }
  return out
}

/** Le contenu existe-t-il encore tel quel ? (il a pu être supprimé par son auteur entre-temps) */
async function current(r: Report): Promise<string | null> {
  if (r.kind === 'message') return (await db.from('circle_messages').select('body').eq('id', r.target_id).maybeSingle()).data?.body ?? null
  if (r.kind === 'plan') return (await db.from('circle_plans').select('note').eq('id', r.target_id).maybeSingle()).data?.note ?? null
  if (r.kind === 'circle') return (await db.from('circles').select('name').eq('id', r.target_id).maybeSingle()).data?.name ?? null
  const p = (await db.from('profiles').select('display_name, avatar_url').eq('id', r.target_id).maybeSingle()).data
  return p ? `${p.display_name}${p.avatar_url ? ' (avec photo)' : ''}` : null
}

async function list() {
  const open = (await db.from('reports').select('*').eq('status', 'open').order('created_at')).data as Report[] ?? []
  const done = (await db.from('reports').select('*').neq('status', 'open').order('handled_at', { ascending: false }).limit(30)).data as Report[] ?? []
  const who = await people([...open, ...done].flatMap((r) => [r.reporter_id ?? '', r.target_user ?? '']))
  const withNow = await Promise.all(open.map(async (r) => ({ ...r, current: await current(r) })))
  return { open: withNow, done, people: who, reasons: REASONS }
}

async function removeContent(r: Report) {
  if (r.kind === 'message') {
    const { error } = await db.from('circle_messages').delete().eq('id', r.target_id); if (error) throw error
  } else if (r.kind === 'plan') {
    const { error } = await db.from('circle_plans').update({ note: null }).eq('id', r.target_id); if (error) throw error
  } else if (r.kind === 'circle') {
    const { error } = await db.from('circles').update({ name: 'Cercle' }).eq('id', r.target_id); if (error) throw error
  } else {
    const { error } = await db.from('profiles').update({ display_name: 'Lecteur', avatar_url: null }).eq('id', r.target_id); if (error) throw error
    const { data } = await db.storage.from('avatars').list(r.target_id, { limit: 1000 })
    const paths = (data ?? []).filter((f) => f.id).map((f) => `${r.target_id}/${f.name}`)
    if (paths.length) await db.storage.from('avatars').remove(paths)
  }
}

async function decide(body: { report?: string; decision?: string; reason?: string; suspend?: boolean }) {
  const reason = (body.reason ?? '').trim().slice(0, 1000)
  if (!body.report || !['remove', 'keep'].includes(body.decision ?? '')) return json({ error: 'requête invalide' }, 400)
  if (reason.length < 5) return json({ error: 'motif à préciser (5 caractères au moins)' }, 400)
  const { data: r } = await db.from('reports').select('*').eq('id', body.report).maybeSingle() as { data: Report | null }
  if (!r) return json({ error: 'signalement introuvable' }, 404)
  if (r.status !== 'open') return json({ error: 'déjà traité' }, 409)
  const remove = body.decision === 'remove'
  const suspend = remove && !!body.suspend && !!r.target_user

  if (remove) await removeContent(r)
  if (suspend) {
    const { error } = await db.auth.admin.updateUserById(r.target_user!, { ban_duration: '876000h' })
    if (error) throw error
  }

  // Tous les signalements ouverts sur ce même contenu reçoivent la même décision.
  const { data: same } = await db.from('reports').select('*').eq('status', 'open').eq('kind', r.kind).eq('target_id', r.target_id) as { data: Report[] | null }
  const all = same?.length ? same : [r]
  const now = new Date().toISOString()
  const { error: upErr } = await db.from('reports').update({ status: remove ? 'removed' : 'kept', decision_reason: reason, handled_at: now }).in('id', all.map((x) => x.id))
  if (upErr) throw upErr

  const label = REASONS[r.reason] ?? r.reason
  const notices: { user_id: string; report_id: string; role: string; title: string; body: string }[] = []
  let mail: { to: string | null; subject: string; body: string } | null = null
  if (remove && r.target_user) {
    const title = suspend ? 'Ton compte est suspendu' : 'Un de tes contenus a été retiré'
    const text = [
      `Le ${day(now)}, ${what(r, true)} a été ${r.kind === 'message' ? 'supprimé' : r.kind === 'plan' ? 'effacé' : 'remplacé'}${suspend ? ', et ton compte a été suspendu' : ''}.`,
      `Motif : ${label}. ${reason}`,
      `Règle appliquée : conditions d’utilisation de Pagaille, ${RULE[r.kind]}.`,
      'Cette décision a été prise par l’éditeur de Pagaille, à la suite d’un signalement, sans traitement automatisé.',
      `Pour la contester, écris à ${CONTACT} en expliquant pourquoi.`,
    ].join('\n\n')
    notices.push({ user_id: r.target_user, report_id: r.id, role: 'author', title, body: text })
    if (suspend) {
      const who = await people([r.target_user])
      mail = { to: who[r.target_user]?.email ?? null, subject: `Pagaille : ${title.toLowerCase()}`, body: text }
    }
  }
  for (const x of all) {
    if (!x.reporter_id) continue
    notices.push({
      user_id: x.reporter_id, report_id: x.id, role: 'reporter', title: 'Suite donnée à ton signalement',
      body: [
        `Tu as signalé ${what(x, false)} le ${day(x.created_at)}.`,
        remove ? `Le contenu a été retiré. ${reason}` : `Le contenu a été conservé : il n’a pas été jugé contraire à la loi ni aux règles de Pagaille. ${reason}`,
        `Merci de ton signalement. Pour toute question, écris à ${CONTACT}.`,
      ].join('\n\n'),
    })
  }
  if (notices.length) { const { error } = await db.from('moderation_notices').insert(notices); if (error) throw error }
  return json({ ok: true, closed: all.length, suspended: suspend, mail })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'méthode non permise' }, 405)
  try {
    const me = await admin(req)
    if (!me) return json({ error: 'réservé à l’éditeur' }, 403)
    const body = await req.json().catch(() => ({}))
    if (body.action === 'list') return json(await list())
    if (body.action === 'decide') return await decide(body)
    return json({ error: 'action inconnue' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: String((e as Error).message ?? e) }, 500)
  }
})
