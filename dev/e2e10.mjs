/* Corrections du 03/12 (faux Supabase, MOCK=1) : étagères perso, couleurs de tranche, ajout depuis Aujourd'hui,
   recherche dans Découvrir, bibliothèque d'un ami en étagères, étagères montrées, slider retiré, recadrage, zone du rituel,
   lectures communes planifiées.
   Lancer : MOCK=1 npx vite build --outDir dist-mock && npx vite preview --outDir dist-mock --port 4173, puis node dev/e2e10.mjs */
import puppeteer from 'puppeteer-core'
const URL = 'http://localhost:4173/'
const out = [], errors = []
const ok = (c, m) => out.push((c ? 'OK   ' : 'ECHEC ') + m)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage()
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()) })
page.on('dialog', (d) => d.accept())
await page.setRequestInterception(true)
page.on('request', (r) => (/^(https?:\/\/(localhost|127\.0\.0\.1)|data:|blob:)/.test(r.url()) ? r.continue() : r.abort()))
await page.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('init')) { localStorage.clear(); sessionStorage.setItem('init', '1') } localStorage.setItem('pagaille.onboarded.u-me', '1') })
await page.setViewport({ width: 1280, height: 1000 })
const click = (re, sel = 'button,a') => page.evaluate((src, sel) => { const r = new RegExp(src); const b = [...document.querySelectorAll(sel)].find((x) => r.test(x.textContent.trim()) && x.offsetParent !== null); b?.click(); return !!b }, re.source, sel)
const text = () => page.evaluate(() => document.body.innerText)
const db = (f) => page.evaluate(f)

// 3a. Ajouter un livre depuis Aujourd'hui
await page.goto(URL + '#aujourdhui', { waitUntil: 'networkidle0' }); await sleep(600)
ok(await click(/^Ajouter un livre$/), 'Aujourd’hui : bouton « Ajouter un livre » présent même avec un livre en cours')
await sleep(400)
ok(await page.evaluate(() => !!document.querySelector('dialog[open]')), 'Aujourd’hui : le bouton ouvre l’ajout')
await page.keyboard.press('Escape'); await sleep(300)

// 3b. Recherche dans Découvrir
await page.goto(URL + '#decouvrir', { waitUntil: 'networkidle0' }); await sleep(500)
const lay = await page.evaluate(() => {
  const f = document.querySelector('.searchbox').getBoundingClientRect(), g = document.querySelector('.genre-bar').getBoundingClientRect()
  return { icon: !!document.querySelector('.searchbox-ico'), under: g.top >= f.bottom, leftAligned: Math.abs(g.left - f.left) < 2, wide: f.width > 600, chips: [...document.querySelectorAll('.genre-bar .chip.on')].map((c) => c.textContent) }
})
ok(lay.icon && lay.under && lay.leftAligned && lay.wide && lay.chips.length === 2, 'Découvrir : recherche en grand avec loupe, tes genres dessous ' + JSON.stringify(lay))
await click(/Modifier/); await sleep(200)
ok(await page.evaluate(() => document.querySelectorAll('#genre-panel .chip').length === 34), 'Découvrir : « Modifier » ouvre les 34 genres')
await page.evaluate(() => [...document.querySelectorAll('#genre-panel .chip')].find((c) => c.textContent === 'Polar').click()); await sleep(300)
ok(await db(() => window.__mockdb.profiles[0].tastes.includes('Polar')) && await page.evaluate(() => [...document.querySelectorAll('.genre-bar .chip.on')].some((c) => /Polar/.test(c.textContent))), 'Découvrir : ajouter un genre depuis le panneau')
await page.evaluate(() => [...document.querySelectorAll('.genre-bar .chip.on')].find((c) => /Polar/.test(c.textContent)).click()); await sleep(300)
ok(await db(() => !window.__mockdb.profiles[0].tastes.includes('Polar')), 'Découvrir : retirer un genre d’un clic sur sa puce')
await click(/^Terminé$/); await sleep(200)
await page.screenshot({ path: '/tmp/e2e10-decouvrir.png' })
await page.type('input[aria-label="Chercher un livre"]', 'cornes joe hill'); await sleep(1400)
let t = await text()
ok(/résultats? pour « cornes joe hill »/.test(t) && /Cornes/.test(t), 'Découvrir : la recherche affiche des résultats')
ok(!/Dans tes goûts|Du moment/.test(t) && !(await page.$('.genre-bar')), 'Découvrir : pendant une recherche, seuls les résultats s’affichent')
await page.screenshot({ path: '/tmp/e2e10-recherche.png' })
ok(await click(/^Ajouter à ma pile$/), 'Découvrir : un résultat s’ajoute')
await sleep(500)
ok(await page.evaluate(() => /Cornes/.test(document.querySelector('dialog[open]')?.innerText ?? '')), 'Découvrir : l’ajout s’ouvre sur le livre trouvé')
await page.keyboard.press('Escape'); await sleep(300)
await page.click('.searchbox-clear'); await sleep(300)
ok(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Chercher un livre' && !document.querySelector('.searchbox input').value && /Du moment/.test(document.body.innerText)), 'Découvrir : × efface, garde le focus et ramène la sélection')

// 1. Étagères perso
await page.goto(URL + '#bibliotheque', { waitUntil: 'networkidle0' }); await sleep(600)
t = await text()
ok(/Favoris/.test(t), 'Bibliothèque : étagère « Favoris » proposée d’office')
await click(/^Organiser les étagères$/); await sleep(300)
await page.type('input[aria-label="Nom de la nouvelle étagère"]', 'SF'); await click(/^Créer$/); await sleep(200)
ok(await click(/^\+ Une saga$/), 'Organiser : étagère proposée en un clic')
await sleep(200)
// Glisser « Terminés » tout en haut par sa poignée, puis enregistrer
const gr = await page.evaluate(() => {
  const g = document.querySelector('dialog[open] li[data-id="fini"] .grip').getBoundingClientRect()
  const top = document.querySelector('dialog[open] .shelf-order li').getBoundingClientRect()
  return { a: [g.x + g.width / 2, g.y + g.height / 2], b: [g.x + g.width / 2, top.y + 4] }
})
await page.mouse.move(...gr.a); await page.mouse.down(); await page.mouse.move(...gr.b, { steps: 14 }); await sleep(100); await page.mouse.up(); await sleep(200)
ok(await page.evaluate(() => document.querySelector('dialog[open] .shelf-order li').dataset.id === 'fini'), 'Organiser : « Terminés » glissé tout en haut par sa poignée')
ok(await page.evaluate(() => !document.querySelector('dialog[open] [aria-label*="tout en haut"]')), 'Organiser : plus de flèches')
// Au clavier : flèche bas puis flèche haut sur la poignée
await page.focus('dialog[open] li[data-id="fini"] .grip'); await page.keyboard.press('ArrowDown'); await sleep(150)
const kb = await page.evaluate(() => [...document.querySelectorAll('dialog[open] .shelf-order li')].map((l) => l.dataset.id).indexOf('fini'))
await page.keyboard.press('ArrowUp'); await sleep(150)
ok(kb === 1 && await page.evaluate(() => document.querySelector('dialog[open] .shelf-order li').dataset.id === 'fini' && document.activeElement.classList.contains('grip')), 'Organiser : la poignée se déplace aussi au clavier et garde le focus')
await click(/^Enregistrer$/); await sleep(500)
const order = await page.evaluate(() => [...document.querySelectorAll('.shelves .shelf-label h3')].map((h) => h.firstChild.textContent.trim()))
ok(order[0] === 'Terminés' && order.includes('SF') && order.includes('Une saga'), 'Étagères : ordre enregistré (Terminés en haut) et nouvelles étagères : ' + order.join(' | '))
ok(Array.isArray(await db(() => window.__mockdb.profiles[0].shelf_layout)), 'Étagères : disposition enregistrée dans le profil')

// Glisser Dune (en cours) sur SF : étiquette posée, statut inchangé
async function dragTo(bookTitle, shelfLabel) {
  const pos = await page.evaluate((bt, sl) => {
    const sp = [...document.querySelectorAll('.spine')].find((s) => s.title === bt)
    sp.scrollIntoView({ block: 'center' })
    const r = sp.getBoundingClientRect()
    const label = [...document.querySelectorAll('.shelves .shelf-label h3')].find((h) => h.firstChild.textContent.trim() === sl)
    const shelf = label.closest('div').parentElement.querySelector('.shelf[data-drop]')
    const s = shelf.getBoundingClientRect()
    return { a: [r.x + r.width / 2, r.y + 30], b: [s.x + s.width / 2, s.y + s.height / 2], inView: s.y > 0 && s.y < innerHeight }
  }, bookTitle, shelfLabel)
  await page.mouse.move(...pos.a); await page.mouse.down(); await page.mouse.move(pos.a[0] + 10, pos.a[1] + 10, { steps: 3 })
  await page.mouse.move(...pos.b, { steps: 12 }); await sleep(150); await page.mouse.up(); await sleep(500)
}
await page.setViewport({ width: 1280, height: 2400 }); await sleep(300)
await dragTo('Dune', 'SF')
let dune = await db(() => window.__mockdb.user_books.find((b) => b.work_id === 'w1'))
ok(dune.shelves?.length === 1 && dune.shelves[0].startsWith('c-sf') && dune.status === 'cours', 'Glisser sur « SF » : étiquette posée, statut gardé')
ok(await page.evaluate(() => [...document.querySelectorAll('.spine')].filter((s) => s.title === 'Dune').length === 2), 'Dune apparaît sur « En cours » ET sur « SF »')

// 2. Couleur de tranche : ouvrir Dune, choisir le blanc, vérifier l'encre
await page.evaluate(() => [...document.querySelectorAll('.spine')].find((s) => s.title === 'Dune').click()); await sleep(500)
await page.evaluate(() => { document.querySelector('details.look').open = true }); await sleep(200) // 14/12 : fiche en page, apparence repliée
t = await page.evaluate(() => document.querySelector('.book-page').innerText)
ok(!/Page atteinte/.test(t), 'Fiche : le curseur « Page atteinte » a disparu')
ok(await page.evaluate(() => { const b = [...document.querySelectorAll('.book-page button')]; const g = b.find((x) => x.textContent === 'Modifier les genres'), e = b.find((x) => x.textContent === 'Changer d’édition'); return g && e && g.className === e.className }), 'Fiche : « Modifier les genres » a la même allure que « Changer d’édition »')
ok(/Tranche/.test(t) && /Couleur/.test(t), 'Fiche : réglage de la couleur de la tranche')
ok(/SF/.test(t) && /Favoris/.test(t), 'Fiche : étagères perso proposées en étiquettes')
await page.evaluate(() => [...document.querySelectorAll('.book-page .swatch')].find((b) => b.getAttribute('aria-label') === 'Tranche #F2EDE4').click()); await sleep(400)
dune = await db(() => window.__mockdb.user_books.find((b) => b.work_id === 'w1'))
ok(dune.spine_color === '#F2EDE4', 'Couleur enregistrée sur le livre')
// Couleur libre (événement change natif)
await page.evaluate(() => { const i = document.querySelector('.book-page input[type=color]'); i.value = '#808080'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })) }); await sleep(400)
dune = await db(() => window.__mockdb.user_books.find((b) => b.work_id === 'w1'))
ok(dune.spine_color === '#808080', 'Couleur libre enregistrée (gris moyen)')
// Favoris par la fiche
await page.evaluate(() => [...document.querySelectorAll('.book-page .chip')].find((b) => b.textContent === 'Favoris').click()); await sleep(400)
dune = await db(() => window.__mockdb.user_books.find((b) => b.work_id === 'w1'))
ok(dune.shelves.includes('c-favoris'), 'Fiche : ranger dans « Favoris »')
await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Retour').click()); await sleep(600)
const ink = await page.evaluate(() => { const s = [...document.querySelectorAll('.spine')].find((x) => x.title === 'Dune'); return [getComputedStyle(s).backgroundColor, getComputedStyle(s).color] })
ok(ink[0] === 'rgb(128, 128, 128)' && (ink[1] === 'rgb(0, 0, 0)' || ink[1] === 'rgb(255, 255, 255)'), 'Tranche grise avec encre lisible : ' + ink.join(' / '))
await page.screenshot({ path: '/tmp/e2e10-biblio.png' })
await page.setViewport({ width: 1280, height: 1000 })

// 5 + 7 + 8. Profil
await page.goto(URL + '#profil', { waitUntil: 'networkidle0' }); await sleep(500)
t = await text()
ok(/Étagères montrées à ton cercle/.test(t), 'Profil : choix des étagères montrées')
await page.evaluate(() => [...document.querySelectorAll('.shown-shelves .chip')].find((b) => /Pile à lire/.test(b.textContent)).click()); await sleep(400)
ok(await db(() => window.__mockdb.profiles[0].shelf_layout.find((d) => d.id === 'lire').shown === false), 'Profil : « Pile à lire » cachée au cercle')
// Zone de clic du rituel : cliquer sous le texte d'aide ne doit pas viser la liste
const zone = await page.evaluate(() => {
  const sel = document.getElementById('pf-ritual'), help = document.getElementById('pf-ritual-help')
  const r = help.getBoundingClientRect()
  const under = document.elementFromPoint(r.x + 20, r.bottom + 6)
  const besideDays = (() => { const d = document.getElementById('pf-days').getBoundingClientRect(); return document.elementFromPoint(d.x + 20, d.bottom + 30) })()
  return { helpInLabel: !!help.closest('label'), underIsLabel: !!under?.closest('label'), besideIsLabel: !!besideDays?.closest('label'), selH: sel.getBoundingClientRect().height }
})
ok(!zone.helpInLabel && !zone.underIsLabel && !zone.besideIsLabel, 'Réglages : le texte et l’espace sous les listes ne déclenchent plus la liste ' + JSON.stringify(zone))
// Recadrage : on fournit une image générée
const fileInput = await page.$('input[type=file][accept="image/*"]')
await page.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 800; c.height = 500
  const x = c.getContext('2d'); x.fillStyle = '#1D3F6E'; x.fillRect(0, 0, 800, 500); x.fillStyle = '#FFDD3C'; x.beginPath(); x.arc(560, 250, 120, 0, 7); x.fill()
  return new Promise((res) => c.toBlob((b) => { const f = new File([b], 'photo.png', { type: 'image/png' }); const dt = new DataTransfer(); dt.items.add(f); const i = document.querySelector('input[type=file][accept="image/*"]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); res() }, 'image/png'))
})
await sleep(700)
ok(await page.evaluate(() => !!document.querySelector('dialog[open] .crop-frame canvas')), 'Photo : le recadrage s’ouvre avant l’envoi')
const fr = await page.evaluate(() => { const r = document.querySelector('.crop-frame').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
await page.evaluate(() => { const z = document.querySelector('.crop-zoom input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(z, '2'); z.dispatchEvent(new Event('input', { bubbles: true })) }); await sleep(200)
await page.mouse.move(...fr); await page.mouse.down(); await page.mouse.move(fr[0] - 80, fr[1], { steps: 6 }); await page.mouse.up(); await sleep(200)
ok(/200 %/.test(await page.evaluate(() => document.querySelector('dialog[open]').innerText)), 'Recadrage : zoom à 200 %')
await page.screenshot({ path: '/tmp/e2e10-crop.png' })
await click(/^Valider$/); await sleep(700)
ok(await db(() => /avatar/.test(window.__mockdb.profiles[0].avatar_url ?? '')), 'Recadrage : photo envoyée et enregistrée')
void fileInput

// 4. Bibliothèque d'Inès en étagères
await page.goto(URL + '#cercle', { waitUntil: 'networkidle0' }); await sleep(800)
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Sa bibliothèque').click()); await sleep(800)
const fl = await page.evaluate(() => {
  const d = document.querySelector('dialog[open]')
  return {
    labels: [...d.querySelectorAll('.shelf-label h3')].map((h) => h.firstChild.textContent.trim()),
    spines: [...d.querySelectorAll('.spine')].map((s) => s.title),
    plank: getComputedStyle(d.querySelector('.shelf')).borderBottomColor,
    yellow: getComputedStyle([...d.querySelectorAll('.spine')].find((s) => s.title === 'Livre de l’ami')).backgroundColor,
  }
})
ok(fl.labels[0] === 'Saga Game of Thrones' && !fl.labels.includes('Terminés'), 'Ami : ses étagères, dans son ordre, sans celles qu’il cache : ' + fl.labels.join(' | '))
ok(!fl.spines.includes('Un livre caché') && fl.spines.includes('Le Trône de fer'), 'Ami : un livre seulement sur une étagère cachée n’apparaît pas')
ok(fl.plank === 'rgb(34, 35, 43)', 'Ami : son bois (laqué noir) : ' + fl.plank)
ok(fl.yellow === 'rgb(255, 221, 60)', 'Ami : ses couleurs de tranches')
await page.evaluate(() => [...document.querySelectorAll('dialog[open] .spine')].find((s) => s.title === 'Le Trône de fer').click()); await sleep(200)
ok(/George R\. R\. Martin/.test(await page.evaluate(() => document.querySelector('dialog[open]').innerText)), 'Ami : toucher une tranche affiche le livre')
await page.screenshot({ path: '/tmp/e2e10-ami.png' })
await page.keyboard.press('Escape'); await sleep(300)

// Discussion : envoyer un message ne fait pas bouger la page, seulement le fil
await page.evaluate(() => window.scrollTo(0, 900)); await sleep(200)
const y0 = await page.evaluate(() => scrollY)
await page.type('.chatbox input[aria-label="Ton message"]', 'Test sans saut de page')
await page.evaluate(() => [...document.querySelectorAll('.chatbox button')].find((b) => b.textContent === 'Envoyer').click()); await sleep(600)
const chatState = await page.evaluate(() => { const c = document.querySelector('.chatbox .chat'); return { y: scrollY, bottom: c.scrollHeight - c.scrollTop - c.clientHeight < 4, last: c.innerText.includes('Test sans saut de page') } })
ok(chatState.y === y0 && chatState.bottom && chatState.last, `Discussion : la page ne bouge pas (${y0} → ${chatState.y}), le fil descend au dernier message`)

// 9. Planifier une lecture commune
ok(await click(/^Planifier$/), 'Cercle : bouton « Planifier »')
await sleep(200)
await page.type('#pl-note', 'On avance tous dans Dune'); await click(/^Planifier et prévenir le cercle$/); await sleep(600)
t = await text()
ok(/Lectures communes prévues/.test(t) && /On avance tous dans Dune/.test(t) && /Je viens ✓/.test(t), 'Plan créé, je suis inscrit')
ok(await db(() => window.__mockdb.circle_messages.some((m) => /Lecture commune prévue/.test(m.body))), 'Plan annoncé dans la discussion')
await click(/^Je viens ✓$/); await sleep(300)
ok(await db(() => window.__mockdb.circle_plan_rsvps.length === 0), 'Je ne viens plus : réponse retirée')
// Un plan qui commence maintenant propose de rejoindre
await db(() => window.__mockdb.circle_plans.push({ id: 'p-now', circle_id: 'c1', created_by: 'u-ines', starts_at: new Date(Date.now() - 5 * 60e3).toISOString(), minutes: 30, note: null, created_at: new Date().toISOString() }))
// (la fausse base vit dans la page : on change d'onglet sans recharger)
await page.evaluate(() => { location.hash = '#aujourdhui' }); await sleep(400); await page.evaluate(() => { location.hash = '#cercle' }); await sleep(900)
t = await text()
ok(/C’est maintenant/i.test(t) && /Rejoindre la lecture/.test(t), 'Plan en cours : « C’est maintenant » + « Rejoindre la lecture »')
await page.screenshot({ path: '/tmp/e2e10-plans.png', fullPage: true })
await page.evaluate(() => { location.hash = '#aujourdhui' }); await sleep(900)
await page.screenshot({ path: '/tmp/e2e10-today.png' })
ok(/Lecture commune maintenant/i.test(await text()), 'Aujourd’hui : la lecture commune en cours est signalée')

// Téléphone
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
await page.goto(URL + '#bibliotheque', { waitUntil: 'networkidle0' }); await sleep(500)
await click(/^Organiser les étagères$/); await sleep(300)
const over = await page.evaluate(() => { const d = document.querySelector('dialog[open]'); return d.scrollWidth - d.clientWidth })
ok(over <= 1, 'Téléphone : « Organiser » tient dans la largeur')
// Au doigt : glisser la poignée de la dernière étagère vers le haut
const tg = await page.evaluate(() => { const l = [...document.querySelectorAll('dialog[open] .shelf-order li')]; const g = l.at(-1).querySelector('.grip').getBoundingClientRect(); const t = l[0].getBoundingClientRect(); return { id: l.at(-1).dataset.id, a: [g.x + g.width / 2, g.y + g.height / 2], b: [g.x + g.width / 2, t.y + 4] } })
await page.touchscreen.touchStart(...tg.a)
for (let k = 1; k <= 12; k++) await page.touchscreen.touchMove(tg.a[0], tg.a[1] + (tg.b[1] - tg.a[1]) * k / 12)
await page.touchscreen.touchEnd(); await sleep(200)
ok(await page.evaluate((id) => document.querySelector('dialog[open] .shelf-order li').dataset.id === id, tg.id), 'Téléphone : glisser au doigt la dernière étagère tout en haut')
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
await page.screenshot({ path: '/tmp/e2e10-tel.png' })
await page.keyboard.press('Escape'); await sleep(300)
await page.goto(URL + '#decouvrir', { waitUntil: 'networkidle0' }); await sleep(400)
ok(await page.evaluate(() => { const s = document.querySelector('.searchbox').getBoundingClientRect(), t = document.querySelector('.genre-bar').getBoundingClientRect(); return t.top >= s.bottom && s.right <= innerWidth && innerWidth === 390 }), 'Téléphone : recherche puis genres, sans déborder')
await page.screenshot({ path: '/tmp/e2e10-decouvrir-tel.png' })
await page.screenshot({ path: '/tmp/e2e10-tel.png' })

ok(!errors.length, 'aucune erreur JS' + (errors.length ? ' : ' + errors.join(' ; ') : ''))
console.log(out.join('\n'))
await browser.close()
