/* Images venues de services extérieurs (Open Library, Google Books) : on les fait passer par la fonction
   serveur « cover » pour que le navigateur du lecteur ne contacte jamais ces services directement
   (son adresse IP resterait sinon chez eux). Les images de notre propre stockage passent telles quelles. */

const EXTERNAL = /^https:\/\/(covers\.openlibrary\.org|books\.google\.com|books\.googleusercontent\.com)\//

export function relayUrl(url: string, base: string | undefined): string {
  if (!base || !EXTERNAL.test(url)) return url
  return `${base.replace(/\/$/, '')}/functions/v1/cover?u=${encodeURIComponent(url)}`
}

/** Adresse à mettre dans `src` pour une couverture. */
export const ext = (url: string | null | undefined): string | null =>
  url ? relayUrl(url, import.meta.env.VITE_SUPABASE_URL as string | undefined) : null
