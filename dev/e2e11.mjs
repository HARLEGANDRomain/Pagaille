/* Corrections du 14/12 (faux Supabase, MOCK=1) : signets ÷ 2, épaisseur de tranche, page d'un livre (apparence repliable),
   ordre des livres au glisser-déposer, fil du cercle (temps écoulé, nouveaux événements, ajouts groupés, repli),
   pourcentage détaché, bouton boutique flottant, aperçus d'ambiance au premier toucher.
   Lancer : MOCK=1 npx vite build --outDir dist-mock && npx vite preview --outDir dist-mock --port 4173, puis node dev/e2e11.mjs */
import puppeteer from 'puppeteer-core'
const URL = 'http://localhost:4173/'
const out = [], errors = []
const ok = (c, m) => out.push((c ? 'OK   ' : 'ECHEC ') + m)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage()
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()) })
await page.setRequestInterception(true)
page.on('request', (r) => (/^(https?:\/\/(localhost|127\.0\.0\.1)|data:|blob:)/.test(r.url()) ? r.continue() : r.abort()))
await page.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('init')) { localStorage.clear(); sessionStorage.setItem('init', '1') } localStorage.setItem('pagaille.onboarded.u-me', '1') })
await page.setViewport({ width: 1280, height: 2400 })
const click = (re, sel = 'button,a') => page.evaluate((src, sel) => { const r = new RegExp(src); const b = [...document.querySelectorAll(sel)].find((x) => r.test(x.textContent.trim()) && x.offsetParent !== null); b?.click(); return !!b }, re.source, sel)
const text = () => page.evaluate(() => document.body.innerText)
const db = (f, ...a) => page.evaluate(f, ...a)
const spinesOf = (label) => page.evaluate((l) => {
  const h = [...document.querySelectorAll('.shelves .shelf-label h3')].find((x) => x.firstChild.textContent.trim() === l)
  return [...h.closest('div').parentElement.querySelectorAll('.shelf[data-drop] .spine[data-id]')].map((s) => s.dataset.id)
}, label)
/** Glisse la tranche `id` et la lâche sur le côté gauche de la tranche `beforeId` (ou au centre d'une étagère vide). */
async function drag(id, beforeId, label) {
  const p = await page.evaluate((id, beforeId, l) => {
    const sp = document.querySelector(`.spine[data-id="${id}"]`); sp.scrollIntoView({ block: 'center' })
    const r = sp.getBoundingClientRect()
    let b
    if (beforeId) { const t = document.querySelector(`.spine[data-id="${beforeId}"]`).getBoundingClientRect(); b = [t.x + 2, t.y + t.height / 2] }
    else { const h = [...document.querySelectorAll('.shelves .shelf-label h3')].find((x) => x.firstChild.textContent.trim() === l); const s = h.closest('div').parentElement.querySelector('.shelf[data-drop]').getBoundingClientRect(); b = [s.x + s.width - 30, s.y + s.height / 2] }
    return { a: [r.x + r.width / 2, r.y + 30], b }
  }, id, beforeId, label)
  await page.mouse.move(...p.a); await page.mouse.down(); await page.mouse.move(p.a[0] + 10, p.a[1] + 10, { steps: 3 })
  await page.mouse.move(...p.b, { steps: 12 }); await sleep(120)
  const marker = await page.evaluate(() => !!document.querySelector('.ins-before,.ins-after'))
  await page.mouse.up(); await sleep(500)
  return marker
}

// 1. Signets ÷ 2 : montants affichés dans les missions
await page.goto(URL + '#aujourdhui', { waitUntil: 'networkidle0' }); await sleep(600)
const t0 = await text()
ok(/Valide les \d missions/.test(t0) && /\b50\b/.test(t0) && !/\b100\b(?! ?%)/.test(t0.split('Valide les')[1]?.slice(0, 40) ?? ''), 'Signets : mission finale à 50')
ok(/Lis \d jours différents[\s\S]{0,40}\b30\b/.test(t0), 'Signets : mission des jours à 30')
ok(/Page \d+ sur \d+ \d+ % du livre/.test(t0) && !!(await page.$('.pct-chip')), 'Pourcentage détaché du nombre de pages (« % du livre » en pastille)')

// 2. Bouton boutique flottant
const fab = await page.evaluate(() => { const f = document.querySelector('.shop-fab'), c = document.querySelector('.chat-fab'); if (!f) return null; const a = f.getBoundingClientRect(), b = c?.getBoundingClientRect(); return { text: f.innerText, overlap: b ? !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right) : false, fixed: getComputedStyle(f).position } })
ok(fab && fab.fixed === 'fixed' && /Boutique/.test(fab.text) && !fab.overlap, 'Boutique : bouton flottant, sans chevaucher la bulle ' + JSON.stringify(fab))
ok(!(await page.$('.head-actions .wallet-chip')) && !(await page.$('.rail-foot a.wallet')), 'Boutique : anciens accès (pastille, lien du rail) retirés')
for (const r of ['bibliotheque', 'decouvrir', 'cercle', 'profil']) {
  await page.goto(URL + '#' + r, { waitUntil: 'networkidle0' }); await sleep(250)
  ok(!!(await page.$('.shop-fab')), `Boutique : bouton présent sur ${r}`)
}
await page.click('.shop-fab'); await sleep(500)
ok((await page.evaluate(() => location.hash)) === '#boutique' && !(await page.$('.shop-fab')), 'Boutique : le bouton y mène, et disparaît dans la boutique')

// 3. Ordre dans une étagère
await page.goto(URL + '#bibliotheque', { waitUntil: 'networkidle0' }); await sleep(600)
ok(await page.evaluate(() => document.querySelector('select[aria-label="Trier"]').value === 'manuel'), 'Tri par défaut : « Ton ordre »')
let fini = await spinesOf('Terminés')
const moved = fini[4]
const marker = await drag(moved, fini[0])
fini = await spinesOf('Terminés')
ok(marker, 'Glisser : repère de dépose affiché pendant le survol')
ok(fini[0] === moved, 'Même étagère : le livre se pose là où on le lâche (en tête)')
ok(await db((m) => window.__mockdb.profiles[0].shelf_layout?.find((d) => d.id === 'fini')?.order?.[0] === m, moved), 'Même étagère : ordre enregistré dans shelf_layout')
// (le faux Supabase repart de zéro au rechargement : on change d'onglet et on revient)
await page.evaluate(() => { location.hash = 'aujourdhui' }); await sleep(400); await page.evaluate(() => { location.hash = 'bibliotheque' }); await sleep(600)
ok((await spinesOf('Terminés'))[0] === moved, 'Ordre gardé en quittant la bibliothèque puis en y revenant')
// Vers une autre étagère, entre deux livres
const cours = await spinesOf('En cours'), pile = await spinesOf('Pile à lire')
await drag(pile[0], cours[1])
const cours2 = await spinesOf('En cours')
ok(cours2.length === 3 && cours2[1] === pile[0], 'Autre étagère : posé entre les deux livres, pas en dernier ' + JSON.stringify(cours2.map((x) => cours2.indexOf(x))))
ok(await db((id) => window.__mockdb.user_books.find((b) => b.id === id).status === 'cours', pile[0]), 'Autre étagère : statut changé')
// Avec un autre tri, réordonner repasse sur « Ton ordre »
await page.select('select[aria-label="Trier"]', 'titre'); await sleep(300)
const ft = await spinesOf('Terminés')
await drag(ft[3], ft[1])
ok(await page.evaluate(() => document.querySelector('select[aria-label="Trier"]').value === 'manuel') && (await spinesOf('Terminés'))[1] === ft[3], 'Tri « Titre » : réordonner passe sur « Ton ordre » et garde la place')

// 4. Page d'un livre
const first = (await spinesOf('En cours'))[0]
await page.evaluate((id) => document.querySelector(`.spine[data-id="${id}"]`).click(), first); await sleep(700)
ok(await page.evaluate((id) => location.hash === '#livre/' + id, first) && !(await page.$('dialog[open]')), 'Fiche : page entière (#livre/…), plus de tiroir')
const pg = await page.evaluate(() => {
  const look = document.querySelector('details.look'), res = [...document.querySelectorAll('.book-page h2')].find((h) => h.textContent === 'Résumé')
  return { look: !!look, closed: look && !look.open, below: look && res && (res.compareDocumentPosition(look) & Node.DOCUMENT_POSITION_FOLLOWING) > 0, nav: document.querySelector('.nav a[aria-current="page"]')?.textContent, colorHidden: look.getBoundingClientRect().height < 90 }
})
ok(pg.look && pg.closed && pg.below && pg.colorHidden, 'Fiche : apparence en bas, repliée par défaut ' + JSON.stringify(pg))
ok(/Bibliothèque/.test(pg.nav ?? ''), 'Fiche : l’onglet Bibliothèque reste allumé')
await page.click('details.look > summary'); await sleep(300)
ok(await page.evaluate(() => document.querySelector('details.look').open && localStorage.getItem('pagaille.bookpage.look') === '1'), 'Fiche : l’apparence se déplie, et c’est retenu')
// Épaisseur choisie
const auto = await page.evaluate(() => document.querySelector('.thickness input[type=number]').value)
await page.evaluate(() => { const i = document.querySelector('.thickness input[type=number]'); i.focus() })
await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control'); await page.keyboard.type('80'); await page.keyboard.press('Enter'); await sleep(400)
ok(await db((id) => window.__mockdb.user_books.find((b) => b.id === id).spine_width === 80, first), `Épaisseur : 80 px enregistrés (auto était ${auto} px)`)
ok(await page.evaluate(() => document.querySelector('.spine-preview .spine').style.getPropertyValue('--w') === '80px'), 'Épaisseur : aperçu à 80 px')
await click(/^Choisie$/); await click(/^Automatique/); await sleep(400)
ok(await db((id) => window.__mockdb.user_books.find((b) => b.id === id).spine_width == null, first), 'Épaisseur : retour en automatique')
await page.evaluate(() => { const i = document.querySelector('.thickness input[type=number]'); i.focus() })
await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control'); await page.keyboard.type('14'); await page.keyboard.press('Enter'); await sleep(400)
await click(/← Retour/); await sleep(600)
ok(await page.evaluate(() => location.hash === '#bibliotheque'), 'Fiche : « Retour » ramène à la bibliothèque')
ok(await page.evaluate((id) => { const s = document.querySelector(`.shelf .spine[data-id="${id}"]`); return s.getBoundingClientRect().width === 14 && s.classList.contains('xthin') }, first), 'Épaisseur : tranche de 14 px dans la bibliothèque, titre masqué')
// Lien direct
await page.goto(URL + '#livre/inconnu', { waitUntil: 'networkidle0' }); await sleep(400)
ok(/Livre introuvable/.test(await text()), 'Fiche : lien vers un livre inconnu → message, pas d’écran blanc')

// 5. Fil du cercle
await page.goto(URL + '#cercle', { waitUntil: 'networkidle0' }); await sleep(800)
const feed = await page.evaluate(() => { const s = [...document.querySelectorAll('section')].find((x) => /Ce qui s’est passé/.test(x.querySelector('h2')?.textContent ?? '')); return { txt: s.innerText, times: [...s.querySelectorAll('time.ev-time')].map((t) => t.textContent), titled: [...s.querySelectorAll('time.ev-time')].every((t) => !!t.title) } })
ok(/Kagurugi a ajouté 4 livres : Dune, Ça, Après et 1 autre/.test(feed.txt), 'Cercle : ajouts en rafale regroupés (le testeur apparaît)')
ok(/Inès a lu 34 pages de Maus en 40 minutes avec le cercle/.test(feed.txt) && /Malo tient sa lecture depuis 4 semaines/.test(feed.txt) && /Tu as validé toutes tes missions/.test(feed.txt) && /Inès a commencé Maus/.test(feed.txt) && /Malo a terminé 7 lettres/.test(feed.txt), 'Cercle : lecture, série, missions, début, fin')
ok(feed.times.includes('2 h') && feed.times.includes('1 jour') && feed.times.includes('30 jours') && feed.times.includes('1 mois') && feed.titled, 'Cercle : temps écoulé (2 h, 1 jour, 30 jours, 1 mois) avec date complète au survol ' + JSON.stringify(feed.times))
const cheers = await page.evaluate(() => [...document.querySelectorAll('.event .cheer')].length)
ok(cheers === 2, 'Cercle : « Bravo » seulement sur les livres terminés ou laissés de côté')
await page.evaluate(() => { localStorage.setItem('mock.noevents', '1') }); await page.reload({ waitUntil: 'networkidle0' }); await sleep(800)
ok(/Inès a terminé Maus/.test(await text()), 'Cercle : avant la migration, repli sur l’ancien fil sans erreur')
await page.evaluate(() => localStorage.removeItem('mock.noevents'))

// 6. Téléphone : aperçus d'ambiance au premier toucher
await page.emulate({ viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36' })
await page.goto(URL + '#boutique', { waitUntil: 'networkidle0' }); await sleep(700)
const sw = await page.$$('.swatch-scene')
await sw[0].evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(200)
await sw[0].tap(); await sleep(300)
ok(await sw[0].evaluate((e) => e.getAttribute('aria-pressed') === 'true'), 'Téléphone : un seul toucher lance l’aperçu')
await sw[0].tap(); await sleep(300)
ok(await sw[0].evaluate((e) => e.getAttribute('aria-pressed') === 'false'), 'Téléphone : un second toucher l’arrête')
await sw[1].evaluate((e) => e.scrollIntoView({ block: 'center' })); await sw[1].tap(); await sleep(300)
ok(await sw[1].evaluate((e) => e.getAttribute('aria-pressed') === 'true') && await sw[0].evaluate((e) => e.getAttribute('aria-pressed') === 'false'), 'Téléphone : un autre aperçu au premier toucher, un seul à la fois')
await page.goto(URL + '#aujourdhui', { waitUntil: 'networkidle0' }); await sleep(600)
const mfab = await page.evaluate(() => { const f = document.querySelector('.shop-fab').getBoundingClientRect(), c = document.querySelector('.chat-fab')?.getBoundingClientRect(), n = document.querySelector('.rail').getBoundingClientRect(); return { inView: f.bottom <= innerHeight && f.right <= innerWidth, overChat: c ? !(f.bottom <= c.top || f.top >= c.bottom) : false, overNav: f.bottom > n.top } })
ok(mfab.inView && !mfab.overChat && !mfab.overNav, 'Téléphone : bouton boutique visible, ni sur la bulle ni sur la barre ' + JSON.stringify(mfab))
await page.screenshot({ path: '/tmp/e2e11-tel.png' })
await page.goto(URL + '#livre/' + first, { waitUntil: 'networkidle0' }); await sleep(600)
ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'Téléphone : page du livre sans défilement horizontal')
await page.screenshot({ path: '/tmp/e2e11-livre-tel.png', fullPage: true })

await page.emulate({ viewport: { width: 1280, height: 1000 }, userAgent: 'Mozilla/5.0 Chrome/130' })
await page.goto(URL + '#livre/' + first, { waitUntil: 'networkidle0' }); await sleep(600)
await page.screenshot({ path: '/tmp/e2e11-livre.png', fullPage: true })
await page.goto(URL + '#cercle', { waitUntil: 'networkidle0' }); await sleep(700)
await page.evaluate(() => [...document.querySelectorAll('h2')].find((h) => /Ce qui s’est passé/.test(h.textContent)).scrollIntoView())
await page.screenshot({ path: '/tmp/e2e11-fil.png' })

console.log(out.join('\n'))
console.log(errors.length ? 'ERREURS JS :\n' + errors.join('\n') : 'Aucune erreur JS')
console.log(`${out.filter((x) => x.startsWith('OK')).length}/${out.length}`)
await browser.close()
