import { describe, expect, it } from 'vitest'
import { relayUrl } from './extimg'

const B = 'https://x.supabase.co'

describe('relayUrl', () => {
  it('fait passer Open Library et Google par le relais', () => {
    expect(relayUrl('https://covers.openlibrary.org/b/isbn/9782070360024-M.jpg?default=false', B))
      .toBe(`${B}/functions/v1/cover?u=${encodeURIComponent('https://covers.openlibrary.org/b/isbn/9782070360024-M.jpg?default=false')}`)
    expect(relayUrl('https://books.google.com/books/content?id=abc&zoom=1', B + '/')).toContain('/functions/v1/cover?u=https%3A%2F%2Fbooks.google.com')
  })
  it('laisse passer notre stockage, les data: et les autres hôtes', () => {
    for (const u of [`${B}/storage/v1/object/public/covers/u/c.webp`, 'data:image/svg+xml,x', 'http://covers.openlibrary.org/b/id/1-M.jpg'])
      expect(relayUrl(u, B)).toBe(u)
  })
  it('sans configuration, ne touche à rien', () => {
    expect(relayUrl('https://covers.openlibrary.org/b/id/1-M.jpg', undefined)).toBe('https://covers.openlibrary.org/b/id/1-M.jpg')
  })
})
