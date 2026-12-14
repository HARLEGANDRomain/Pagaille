/* Fonction serveur « cover » : relais des images de couverture.
   Le navigateur ne contacte plus Open Library ni Google : c'est ce serveur (Europe) qui récupère l'image,
   donc l'adresse IP des lecteurs ne part plus chez ces services.
   Une balise <img> n'envoie pas de jeton : la fonction est publique (déployée sans vérification JWT),
   mais elle ne relaie QUE des images, et seulement depuis les hôtes de la liste ci-dessous. */

const HOSTS = new Set(['covers.openlibrary.org', 'books.google.com', 'books.googleusercontent.com'])
const MAX = 3 * 1024 * 1024 // 3 Mo : une couverture pèse en général moins de 100 ko
const CORS = { 'Access-Control-Allow-Origin': '*' }

const fail = (status: number, msg: string) =>
  new Response(msg, { status, headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET, OPTIONS' } })
  if (req.method !== 'GET') return fail(405, 'méthode non permise')

  let target: URL
  try { target = new URL(new URL(req.url).searchParams.get('u') ?? '') } catch { return fail(400, 'adresse invalide') }
  if (target.protocol !== 'https:' || !HOSTS.has(target.hostname)) return fail(403, 'hôte non autorisé')

  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 8000)
  try {
    // Pas d'en-tête de l'utilisateur relayé (ni cookie, ni referer, ni IP).
    const r = await fetch(target, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'Pagaille/1.0 (relais de couvertures)' } })
    if (!r.ok) return fail(r.status === 404 ? 404 : 502, 'pas de couverture')
    const type = r.headers.get('content-type') ?? ''
    if (!type.startsWith('image/')) return fail(502, 'pas une image')
    const len = Number(r.headers.get('content-length') ?? 0)
    if (len > MAX) return fail(413, 'image trop lourde')
    const buf = new Uint8Array(await r.arrayBuffer())
    if (buf.byteLength > MAX) return fail(413, 'image trop lourde')
    return new Response(buf, {
      headers: { ...CORS, 'Content-Type': type, 'Cache-Control': 'public, max-age=2592000, immutable', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch {
    return fail(504, 'source injoignable')
  } finally {
    clearTimeout(t)
  }
})
