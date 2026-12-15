import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { markGeo, markLook } from './bookmarks'
import { DEFAULTS, ITEMS } from './cosmetics'

describe('marque-page : mesures', () => {
  it('reste en proportion sur toutes les tranches (12 à 90 px, aperçus compris)', () => {
    for (const h of [44, 140, 150, 207]) for (let w = 12; w <= 90; w++) for (const p of [0, 50, 100]) {
      const g = markGeo(w, h, p)
      expect(g.b / w).toBeLessThanOrEqual(0.4)
      expect(g.right).toBeGreaterThan(0)
      expect(g.right + g.b).toBeLessThan(w)
      expect(g.hang).toBeLessThanOrEqual(h * 0.26)
      expect(g.rise).toBeLessThanOrEqual(10) // ne sort pas de l'étagère (14 px de marge)
    }
  })
  it('s’élargit avec le livre et descend avec l’avancement', () => {
    expect(markGeo(60, 180, 50).b).toBeGreaterThan(markGeo(24, 180, 50).b)
    expect(markGeo(40, 180, 90).hang).toBeGreaterThan(markGeo(40, 180, 10).hang)
  })
  it('le titre laisse la place au marque-page quand il passerait dessous', () => {
    expect(markGeo(30, 180, 50).reserve).toBeGreaterThan(markGeo(30, 180, 50).hang)
    expect(markGeo(90, 180, 50).reserve).toBe(0)
  })
})

describe('marque-page : articles', () => {
  it('sans rien de porté : le marque-page d’origine', () => {
    expect(markLook(undefined)).toEqual({ mpforme: 'mpforme-ruban', mpcouleur: 'mpcouleur-surligneur', mpmotif: 'mpmotif-uni', mpdetail: 'mpdetail-rien' })
    expect(markLook({ mpforme: 'mpforme-licorne' }).mpforme).toBe('mpforme-ruban')
  })
  it('l’id commence par sa catégorie (la base s’en sert), l’article par défaut est gratuit', () => {
    for (const i of ITEMS) expect(i.id.split('-')[0]).toBe(i.slot)
    for (const id of Object.values(DEFAULTS)) expect(ITEMS.find((i) => i.id === id)?.price).toBe(0)
  })
  it('la base connaît exactement les mêmes articles et prix', () => {
    const sql = readFileSync(new URL('../../supabase/migrations/20261215_bookmarks_shop.sql', import.meta.url), 'utf8')
    const inBase = Object.fromEntries([...sql.matchAll(/when '([a-z]+-[a-z]+)' then (\d+)/g)].map((m) => [m[1], Number(m[2])]))
    expect(inBase).toEqual(Object.fromEntries(ITEMS.map((i) => [i.id, i.price])))
  })
})
