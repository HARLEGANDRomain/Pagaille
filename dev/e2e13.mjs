/* Étape 3 RGPD (faux Supabase, MOCK=1) : « Tes données » dans le profil.
   Copie des données (fichier JSON), suppression du compte (confirmation écrite, retour à la connexion, appareil nettoyé).
   Lancer : MOCK=1 npx vite build --outDir dist-mock && npx vite preview --outDir dist-mock --port 4173, puis node dev/e2e13.mjs */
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
await page.evaluateOnNewDocument(() => {
  try { if (!sessionStorage.getItem('init')) { localStorage.clear(); sessionStorage.setItem('init', '1'); localStorage.setItem('pagaille.onboarded.u-me', '1'); localStorage.setItem('pagaille.desk.u-me', '{}') } } catch { /* about:blank */ }
  // On garde le contenu du fichier téléchargé pour le vérifier.
  const orig = URL.createObjectURL
  URL.createObjectURL = (b) => { b.text().then((t) => { window.__exported = t }); return orig(b) }
})
await page.setViewport({ width: 1280, height: 1000 })
const click = (re, sel = 'button,a') => page.evaluate((src, sel) => { const r = new RegExp(src); const b = [...document.querySelectorAll(sel)].find((x) => r.test(x.textContent.trim()) && x.offsetParent !== null); b?.click(); return !!b }, re.source, sel)
const text = () => page.evaluate(() => document.body.innerText)
const dlg = () => page.evaluate(() => !!document.querySelector('dialog[open][aria-label="Supprimer ton compte"]'))
const btnOff = () => page.evaluate(() => [...document.querySelectorAll('dialog[open] button')].find((b) => /définitivement/.test(b.textContent)).disabled)

await page.goto(URL + '#profil', { waitUntil: 'networkidle0' }); await sleep(700)
let t = await text()
ok(/Tes données/.test(t) && /Télécharger mes données/.test(t) && /Supprimer mon compte/.test(t), 'Profil : section « Tes données »')

await click(/^Télécharger mes données$/); await sleep(800)
const exp = await page.evaluate(() => window.__exported ?? null)
let parsed = null; try { parsed = JSON.parse(exp) } catch { /* */ }
ok(parsed && parsed.account?.email && Array.isArray(parsed.books) && parsed.books.length > 0, 'Copie : fichier JSON avec compte et livres')

await click(/^Supprimer mon compte$/); await sleep(300)
ok(await dlg(), 'Suppression : fenêtre de confirmation')
t = await text()
ok(/définitivement/.test(t) && /cercle/.test(t) && /télécharger tes données/.test(t), 'Suppression : explique ce qui est effacé, les cercles, la copie')
ok(await btnOff(), 'Suppression : bouton grisé sans confirmation écrite')
await page.type('dialog[open] input', 'supprime'); await sleep(100)
ok(await btnOff(), 'Suppression : « supprime » ne suffit pas')
await page.type('dialog[open] input', 'r'); await sleep(100)
ok(!(await btnOff()), 'Suppression : « supprimer » (minuscules) active le bouton')
await click(/^Annuler$/); await sleep(200)
ok(!(await dlg()) && /Réglages/.test(await text()), 'Annuler : rien ne se passe')
await page.screenshot({ path: '/tmp/e2e13-profil.png', fullPage: true })

await click(/^Supprimer mon compte$/); await sleep(300)
await page.type('dialog[open] input', 'SUPPRIMER')
await page.screenshot({ path: '/tmp/e2e13-dialog.png' })
await page.evaluate(() => [...document.querySelectorAll('dialog[open] button')].find((b) => /définitivement/.test(b.textContent)).click())
await sleep(1200)
t = await text()
ok(/Recevoir un code/.test(t) && /Ton compte et toutes ses données ont été supprimés/.test(t), 'Après suppression : écran de connexion avec confirmation')
ok(await page.evaluate(() => localStorage.getItem('mock.deleted') === '1'), 'La fonction serveur a bien reçu la demande confirmée')
ok(await page.evaluate(() => !Object.keys(localStorage).some((k) => k.includes('u-me'))), 'Appareil : plus aucune donnée de ce compte')
await page.reload({ waitUntil: 'networkidle0' }); await sleep(400)
ok(!/Ton compte et toutes ses données ont été supprimés/.test(await text()), 'La confirmation ne s’affiche qu’une fois')

console.log(out.join('\n'))
console.log(errors.length ? 'ERREURS JS :\n' + errors.join('\n') : 'Aucune erreur JS')
console.log(`${out.filter((x) => x.startsWith('OK')).length}/${out.length}`)
await browser.close()
