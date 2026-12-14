import { describe, expect, it } from 'vitest'
import { booksOn, contrast, inkFor, layoutOf, moveShelf, newShelfId, orderOn, placeIn, spineOf, visibleLayout } from './shelves'
import type { UserBook } from '../types'

const book = (status: UserBook['status'], shelves: string[] = [], spine_color: string | null = null) =>
  ({ id: Math.random().toString(), status, shelves, spine_color, work: { title: 'Dune' } }) as unknown as UserBook

describe('étagères', () => {
  it('disposition par défaut : 4 étagères de statut + Favoris', () => {
    expect(layoutOf(null).map((d) => d.id)).toEqual(['cours', 'lire', 'fini', 'aside', 'c-favoris'])
  })
  it('complète une disposition enregistrée et retire doublons et inconnus', () => {
    const l = layoutOf([{ id: 'c-sf', name: 'SF' }, { id: 'fini' }, { id: 'c-sf', name: 'x' }, { id: 'bizarre' }])
    expect(l.map((d) => d.id)).toEqual(['c-sf', 'fini', 'cours', 'lire', 'aside'])
    expect(l[0].shown).toBe(true)
  })
  it('range un livre sur son statut et sur ses étiquettes', () => {
    const a = book('pause', ['c-sf']), b = book('fini')
    expect(booksOn({ id: 'aside' }, [a, b])).toEqual([a])
    expect(booksOn({ id: 'c-sf' }, [a, b])).toEqual([a])
  })
  it('ne montre aux amis que les étagères cochées', () => {
    expect(visibleLayout([{ id: 'fini', shown: false }, { id: 'c-sf', name: 'SF', shown: true }]).map((d) => d.id)).toEqual(['c-sf', 'cours', 'lire', 'aside'])
  })
  it('déplace une étagère, y compris tout en haut ou tout en bas', () => {
    const l = layoutOf(null)
    expect(moveShelf(l, 'fini', -1).map((d) => d.id).slice(0, 3)).toEqual(['cours', 'fini', 'lire'])
    expect(moveShelf(l, 'c-favoris', -Infinity)[0].id).toBe('c-favoris')
    expect(moveShelf(l, 'cours', Infinity).at(-1)!.id).toBe('cours')
  })
  it('crée des identifiants uniques', () => {
    expect(newShelfId('Saga Game of Thrones', new Set())).toBe('c-saga-game-of-thrones')
    expect(newShelfId('SF', new Set(['c-sf']))).toBe('c-sf-2')
  })
})

describe('couleur des tranches', () => {
  it('choisit une encre lisible sur n’importe quel fond', () => {
    for (const bg of ['#FFFFFF', '#000000', '#FFDD3C', '#1D3F6E', '#808080', '#FF0000', '#00FF00', '#7A2333']) {
      expect(contrast(bg, inkFor(bg))).toBeGreaterThanOrEqual(4.5)
    }
    for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) {
      const bg = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
      expect(contrast(bg, inkFor(bg))).toBeGreaterThanOrEqual(4.5)
    }
    expect(inkFor('#FFFFFF')).toBe('#000000')
    expect(inkFor('#000000')).toBe('#FFFFFF')
  })
  it('garde la couleur tirée du titre sans choix', () => {
    expect(spineOf(book('lire'))[0]).toMatch(/^#/)
    expect(spineOf(book('lire', [], '#ffffff'))).toEqual(['#ffffff', '#000000'])
  })
})

describe('ordre des livres sur une étagère', () => {
  const b = (id: string) => ({ id })
  it('suit l’ordre enregistré, les autres livres à la suite', () => {
    expect(orderOn({ id: 'lire', order: ['c', 'a'] }, [b('a'), b('b'), b('c'), b('d')]).map((x) => x.id)).toEqual(['c', 'a', 'b', 'd'])
    expect(orderOn({ id: 'lire' }, [b('a'), b('b')]).map((x) => x.id)).toEqual(['a', 'b'])
  })
  it('pose le livre là où on le lâche, y compris en tête, en fin et depuis la même étagère', () => {
    const l = layoutOf(null)
    const at = (ids: string[], id: string, i: number) => placeIn(l, 'lire', ids, id, i).find((d) => d.id === 'lire')!.order
    expect(at(['a', 'b', 'c'], 'x', 1)).toEqual(['a', 'x', 'b', 'c'])
    expect(at(['a', 'b', 'c'], 'x', 0)).toEqual(['x', 'a', 'b', 'c'])
    expect(at(['a', 'b', 'c'], 'x', 99)).toEqual(['a', 'b', 'c', 'x'])
    expect(at(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']) // même étagère : l'index est compté sans le livre déplacé
  })
  it('garde l’ordre en relisant la disposition, mais pas des valeurs étranges', () => {
    const l = layoutOf([{ id: 'lire', order: ['a', 3 as unknown as string, 'b'] }])
    expect(l.find((d) => d.id === 'lire')!.order).toEqual(['a', 'b'])
    expect('order' in l.find((d) => d.id === 'cours')!).toBe(false)
  })
})
