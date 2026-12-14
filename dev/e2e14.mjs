/* Étape 4 (faux Supabase, MOCK=1) : signaler un contenu, avis de modération, page de modération de l'éditeur.
   localStorage : 'mock.admin' = '1' (éditeur), 'mock.notice' = '1' (un avis non lu à l'ouverture).
   Lancer : MOCK=1 npx vite build --outDir dist-mock && npx vite preview --outDir dist-mock --port 4173, puis node dev/e2e14.mjs */
import puppeteer from 'puppeteer-core'
const URL = 'http://localhost:4173/'
const out = [], errors = []
const ok = (c, m) => out.push((c ? 'OK   ' : 'ECHEC ') + m)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] })

async function fresh(seed, phone = false) {
  const page = await browser.newPage()
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()) })
  await page.setRequestInterception(true)
  page.on('request', (r) => (/^(https?:\/\/(localhost|127\.0\.0\.1)|data:|blob:)/.test(r.url()) ? r.continue() : r.abort()))
  await page.evaluateOnNewDocument((seed) => {
    try { if (!sessionStorage.getItem('init')) { localStorage.clear(); for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); sessionStorage.setItem('init', '1') }
      localStorage.setItem('pagaille.onboarded.u-me', '1') } catch { /* about:blank */ }
  }, seed)
  if (phone) await page.emulate({ viewport: { width: 375, height: 812, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile' })
  else await page.setViewport({ width: 1280, height: 1000 })
  return page
}
const click = (p, re, sel = 'button,a') => p.evaluate((src, sel) => { const r = new RegExp(src); const b = [...document.querySelectorAll(sel)].find((x) => r.test(x.textContent.trim()) || r.test(x.getAttribute('aria-label') ?? '') && x.offsetParent !== null); b?.click(); return !!b }, re.source, sel)
const text = (p) => p.evaluate(() => document.body.innerText)
const dlg = (p) => p.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.innerText).join('\n'))

// 1. Signaler un message depuis l'onglet Cercle
let p = await fresh({})
await p.goto(URL + '#cercle', { waitUntil: 'networkidle0' }); await sleep(800)
const btns = await p.evaluate(() => [...document.querySelectorAll('.msg-report')].map((b) => b.getAttribute('aria-label')))
ok(btns.length === 2 && btns.every((l) => /Signaler le message de (Inès|Malo)/.test(l)), 'Cercle : un bouton « Signaler » sur chaque message des autres, pas sur les siens')
await p.evaluate(() => document.querySelector('.msg-report[aria-label*="Inès"]').click()); await sleep(300)
let d = await dlg(p)
ok(/Pourquoi ce contenu pose-t-il problème/.test(d) && /bonne foi/.test(d) && /17 ou le 112/.test(d), 'Fenêtre : motifs, déclaration de bonne foi, numéro d’urgence')
await click(p, /^Envoyer le signalement$/); await sleep(200)
ok(/Choisis un motif/.test(await dlg(p)), 'Sans motif : refusé')
await p.evaluate(() => [...document.querySelectorAll('dialog[open] input[type=radio]')].find((r) => r.value === 'haine').click())
await click(p, /^Envoyer le signalement$/); await sleep(200)
ok(/Coche la déclaration/.test(await dlg(p)), 'Sans déclaration de bonne foi : refusé')
await p.evaluate(() => [...document.querySelectorAll('dialog[open] input[type=checkbox]')].pop().click())
await p.type('dialog[open] textarea', 'Elle insulte Malo.')
await click(p, /^Envoyer le signalement$/); await sleep(500)
d = await dlg(p)
const sent = await p.evaluate(() => JSON.parse(localStorage.getItem('mock.lastReport') ?? 'null'))
ok(/Signalement reçu/.test(d) && /avis dans l’appli/.test(d), 'Accusé de réception affiché')
ok(sent?.kind === 'message' && sent?.target_id === '1' && sent?.reason === 'haine' && sent?.details === 'Elle insulte Malo.', 'Envoyé à la base : type, contenu, motif, précisions')
await click(p, /^Fermer$/); await sleep(200)

// 2. Profil d'un ami, nom du cercle
await click(p, /^Sa bibliothèque$/); await sleep(600)
ok(/Signaler ce profil/.test(await dlg(p)), 'Bibliothèque d’un ami : « Signaler ce profil »')
await p.keyboard.press('Escape'); await sleep(200)
ok(/Signaler le nom du cercle/.test(await text(p)), 'Cercle dont on n’est pas propriétaire : « Signaler le nom du cercle »')
await p.close()

// 3. Avis non lu à l'ouverture
p = await fresh({ 'mock.notice': '1' })
await p.goto(URL + '#aujourdhui', { waitUntil: 'networkidle0' }); await sleep(800)
d = await dlg(p)
ok(/Un de tes contenus a été retiré/.test(d) && /Motif : spam/.test(d), 'Avis à l’auteur affiché à l’ouverture (titre, motif)')
await click(p, /^J’ai compris/); await sleep(300)
ok(!/Un de tes contenus a été retiré/.test(await dlg(p)), '« J’ai compris » ferme l’avis')
ok(!/Modération|signalement.? à traiter/.test(await text(p)), 'Non-éditeur : ni bandeau ni page de modération')
await p.goto(URL + '#moderation', { waitUntil: 'networkidle0' }); await sleep(500)
ok(/réservée à l’éditeur/.test(await text(p)), 'Non-éditeur : #moderation refusée')
await p.close()

// 4. Éditeur : signalement → bandeau → décision → avis au signaleur
p = await fresh({ 'mock.admin': '1' })
await p.goto(URL + '#cercle', { waitUntil: 'networkidle0' }); await sleep(800)
await p.evaluate(() => document.querySelector('.msg-report[aria-label*="Malo"]').click()); await sleep(300)
await p.evaluate(() => [...document.querySelectorAll('dialog[open] input[type=radio]')].find((r) => r.value === 'spam').click())
await p.evaluate(() => [...document.querySelectorAll('dialog[open] input[type=checkbox]')].pop().click())
await click(p, /^Envoyer le signalement$/); await sleep(400); await click(p, /^Fermer$/); await sleep(200)
// Le faux Supabase vit en mémoire : on change d'onglet sans recharger la page.
await p.evaluate(() => { location.hash = 'aujourdhui' }); await sleep(800)
ok(/1 signalement à traiter/.test(await text(p)), 'Éditeur : bandeau « 1 signalement à traiter »')
await click(p, /^Modération$/); await sleep(800)
let t = await text(p)
ok(/À traiter \(1\)/.test(t) && /Présent, mais je lis au lit/.test(t) && /Spam ou arnaque/.test(t), 'Page : contenu signalé, motif')
await click(p, /^Retirer le contenu$/); await sleep(200)
ok(/Écris le motif/.test(await text(p)), 'Décision sans motif écrit : refusée')
await p.type('.mod-report textarea', 'Publicité sans rapport avec la lecture.')
await click(p, /^Retirer le contenu$/); await sleep(1000)
t = await text(p)
ok(/Aucun signalement en attente/.test(t) && /Retiré/.test(t) && /Publicité sans rapport/.test(t), 'Après décision : liste vide, décision dans « Derniers traités »')
// L'avis est cherché à chaque changement d'onglet.
await p.evaluate(() => { location.hash = 'cercle' }); await sleep(800)
d = await dlg(p)
ok(/Suite donnée à ton signalement/.test(d), 'Le signaleur reçoit l’avis de suite donnée')
await click(p, /^J’ai compris/); await sleep(300)
ok(!/Présent, mais je lis au lit/.test(await text(p)), 'Le message retiré a disparu du fil')
await p.close()

// 5. Téléphone : bouton visible et fenêtre sans débordement
p = await fresh({}, true)
await p.goto(URL + '#cercle', { waitUntil: 'networkidle0' }); await sleep(800)
await p.evaluate(() => document.querySelector('.msg-report').scrollIntoView({ block: 'center' }))
ok(await p.evaluate(() => { const b = document.querySelector('.msg-report'); const r = b.getBoundingClientRect(); return r.width >= 20 && getComputedStyle(b).opacity > 0.5 }), 'Téléphone : bouton « Signaler » visible sans survol')
await p.evaluate(() => document.querySelector('.msg-report').click()); await sleep(300)
ok(await p.evaluate(() => document.documentElement.scrollWidth <= 376), 'Téléphone : fenêtre sans débordement')
await p.screenshot({ path: '/tmp/e2e14-signaler-tel.png' })
await p.close()

console.log(out.join('\n'))
console.log(errors.length ? 'ERREURS JS :\n' + errors.join('\n') : 'Aucune erreur JS')
console.log(`${out.filter((x) => x.startsWith('OK')).length}/${out.length}`)
await browser.close()
