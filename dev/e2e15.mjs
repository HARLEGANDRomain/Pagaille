/* Marque-pages : proportions dans la bibliothèque, rayon de la boutique (faux Supabase, MOCK=1).
   Lancer : MOCK=1 npx vite build && npx vite preview --port 4173, puis node dev/e2e15.mjs */
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
const URL = 'http://localhost:4173/', DIR = '/tmp/shots15/'
mkdirSync(DIR, { recursive: true })
const out = [], errors = []
const ok = (c, m) => out.push((c ? 'OK   ' : 'ECHEC ') + m)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] })
async function open(hash, { w = 1280, h = 1000, dark = false, seed = '600' } = {}) {
  const page = await browser.newPage()
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()) })
  await page.setRequestInterception(true)
  page.on('request', (r) => (/^(https?:\/\/(localhost|127\.0\.0\.1)|data:)/.test(r.url()) ? r.continue() : r.abort()))
  await page.evaluateOnNewDocument((s) => { localStorage.setItem('mock.seed', s); localStorage.setItem('pagaille.onboarded.u-me', '1') }, seed)
  if (dark) await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }])
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 })
  await page.goto(URL + hash, { waitUntil: 'networkidle0' }); await sleep(800)
  return page
}
const pick = async (p, id) => { await p.evaluate((i) => document.querySelector(`.mark-opt[data-item="${i}"]`).click(), id); await sleep(80) }
const press = async (p, re, wait = 100) => { const r = await p.evaluate((x) => { const b = [...document.querySelectorAll('.mark-foot button')].find((e) => new RegExp(x).test(e.textContent)); if (!b || b.disabled) return false; b.click(); return true }, re); await sleep(wait); return r }
const wallet = (p) => p.$eval('.wallet-chip b', (e) => Number(e.textContent))
const shot = async (p, sel, f) => (await p.$(sel)).screenshot({ path: DIR + f })
/** Le marque-page de chaque tranche, mesuré à l'écran (contour compris). */
const ratios = (p, root) => p.$$eval(root + ' .spine', (l) => l.map((s) => { const m = s.querySelector('.ribbon'); if (!m) return null; const a = s.getBoundingClientRect(), b = m.getBoundingClientRect(); return { w: s.offsetWidth, large: b.width / a.width, long: (b.bottom - a.top) / a.height, dedans: b.left >= a.left && b.right <= a.right } }).filter(Boolean))
try {
  let p = await open('#bibliotheque')
  let r = await ratios(p, '.shelves')
  ok(r.length > 0 && r.every((x) => x.dedans && x.large <= 0.4 && x.long <= 0.3), 'bibliothèque : marque-pages en proportion ' + JSON.stringify(r.map((x) => [x.w, +x.large.toFixed(2), +x.long.toFixed(2)])))
  await p.screenshot({ path: DIR + 'biblio.png', clip: { x: 220, y: 150, width: 1060, height: 420 } })

  await p.evaluate(() => { location.hash = '#boutique' }); await sleep(500)
  r = await ratios(p, '.mark-shelf')
  ok(r.length === 4 && r.every((x) => x.dedans && x.large <= 0.4 && x.long <= 0.3), 'aperçu : 4 épaisseurs, en proportion')
  ok(/actuel/.test(await p.$eval('.mark-foot', (e) => e.textContent)), 'rien d’essayé : marque-page actuel')
  await pick(p, 'mpforme-plume'); await pick(p, 'mpcouleur-ocean'); await pick(p, 'mpmotif-chevrons'); await pick(p, 'mpdetail-lune')
  ok(/370/.test(await p.$eval('.mark-foot', (e) => e.textContent)), 'essai : total 370')
  await shot(p, '#marque-pages', 'rayon.png')
  ok(await press(p, 'Revenir') && /actuel/.test(await p.$eval('.mark-foot', (e) => e.textContent)), '« Revenir au mien » annule l’essai')
  const before = await wallet(p)
  await pick(p, 'mpforme-pointe'); await pick(p, 'mpcouleur-cerise'); await pick(p, 'mpmotif-pois'); await pick(p, 'mpdetail-etoile')
  await press(p, 'Acheter'); ok(await wallet(p) === before, 'rien n’est débité avant de confirmer')
  await press(p, 'Confirmer', 900)
  ok(before - await wallet(p) === 260, `achat groupé : -${before - await wallet(p)} signets`)
  ok(/actuel/.test(await p.$eval('.mark-foot', (e) => e.textContent)), 'la composition est portée')
  await pick(p, 'mpforme-ruban'); ok(await press(p, '^Utiliser', 500), 'article offert ou déjà acheté : « Utiliser » sans payer')
  await pick(p, 'mpforme-pointe'); ok(await press(p, '^Utiliser', 500) && before - await wallet(p) === 260, 'reprendre un article acheté ne coûte rien')
  await p.evaluate(() => { location.hash = '#bibliotheque' }); await sleep(600)
  ok(await p.$eval('.shelves .ribbon', (m) => m.innerHTML.includes('#C8324A') || m.innerHTML.includes('rgb(200, 50, 74)')), 'bibliothèque : nouveau marque-page sur les livres en cours')
  await p.screenshot({ path: DIR + 'biblio2.png', clip: { x: 220, y: 150, width: 1060, height: 420 } })

  // Page du livre : le plus gros livre possible, dans la miniature de 44 px
  await p.evaluate(() => document.querySelector('.shelves .spine:has(.ribbon)').click()); await sleep(600)
  const mini = await p.evaluate(() => { const s = document.querySelector('.look-mini .spine').getBoundingClientRect(), m = document.querySelector('.look-mini .ribbon').getBoundingClientRect(); return [(m.bottom - s.top) / s.height, m.width / s.width] })
  ok(mini[0] < 0.5 && mini[1] <= 0.4, 'miniature de la page livre : en proportion ' + mini.map((x) => x.toFixed(2)))
  await (await p.$('.look')).screenshot({ path: DIR + 'mini.png' })
  await p.close()

  // Bibliothèque d'un ami : SON marque-page, à la couleur de SON surligneur
  p = await open('#cercle')
  await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Inès/.test(b.getAttribute('aria-label') ?? b.textContent))?.click()); await sleep(900)
  const ami = await p.evaluate(() => { const m = document.querySelector('.friend-shelves .ribbon'); return m && { c: getComputedStyle(m.querySelector(':scope > path')).fill, d: m.querySelector(':scope > path').getAttribute('d').includes('q') } })
  ok(ami?.c === 'rgb(127, 224, 184)' && ami.d, 'bibliothèque d’Inès : sa vague, sa menthe ' + JSON.stringify(ami))
  await p.screenshot({ path: DIR + 'amie.png' })
  await p.close()

  p = await open('#boutique', { seed: '20' })
  await pick(p, 'mpcouleur-or')
  ok(await p.$eval('.mark-foot .primary', (b) => b.disabled && /Encore/.test(b.textContent)), 'pas assez de signets : bouton bloqué, manque affiché')
  await p.close()

  p = await open('#boutique', { w: 390, h: 844, dark: true })
  await pick(p, 'mpmotif-damier'); await pick(p, 'mpdetail-gland')
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'téléphone : pas de débordement')
  await p.evaluate(() => document.querySelector('[data-item="mpmotif-uni"]').scrollIntoView({ block: 'center' })); await sleep(200)
  await p.screenshot({ path: DIR + 'tel.png' })
} catch (e) { errors.push('parcours: ' + e.stack) }
await browser.close()
console.log(out.join('\n')); console.log(errors.length ? errors.join('\n') : 'aucune erreur JS')
