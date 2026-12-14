/* Pages légales et accord aux CGU (faux Supabase, MOCK=1).
   - écran de connexion : liens, case « 15 ans + CGU » obligatoire, page légale par-dessus puis retour ;
   - nouveau compte : l'accord coché à la connexion est enregistré sans seconde demande ;
   - compte existant sans accord (localStorage['mock.terms'] = '0') : fenêtre d'accord bloquante ;
   - connecté : page légale par-dessus l'onglet, retour au même onglet ; profil ; téléphone sans débordement.
   Lancer : MOCK=1 npx vite build --outDir dist-mock && npx vite preview --outDir dist-mock --port 4173, puis node dev/e2e12.mjs */
import puppeteer from 'puppeteer-core'
const URL = 'http://localhost:4173/'
const out = [], errors = []
const ok = (c, m) => out.push((c ? 'OK   ' : 'ECHEC ') + m)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] })

async function fresh(seed) {
  const page = await browser.newPage()
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()) })
  await page.setRequestInterception(true)
  page.on('request', (r) => (/^(https?:\/\/(localhost|127\.0\.0\.1)|data:|blob:)/.test(r.url()) ? r.continue() : r.abort()))
  await page.evaluateOnNewDocument((seed) => {
    try { if (!sessionStorage.getItem('init')) { localStorage.clear(); for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); sessionStorage.setItem('init', '1') }
    localStorage.setItem('pagaille.onboarded.u-me', '1') } catch { /* about:blank */ }
  }, seed)
  await page.setViewport({ width: 1280, height: 1000 })
  return page
}
const click = (page, re, sel = 'button,a') => page.evaluate((src, sel) => { const r = new RegExp(src); const b = [...document.querySelectorAll(sel)].find((x) => r.test(x.textContent.trim()) && x.offsetParent !== null); b?.click(); return !!b }, re.source, sel)
const text = (page) => page.evaluate(() => document.body.innerText)
const legalOpen = (page) => page.evaluate(() => document.querySelector('.legal h1')?.textContent ?? null)
const gateOpen = (page) => page.evaluate(() => !!document.querySelector('dialog[open][aria-label="Conditions d’utilisation"]'))

// 1. Écran de connexion (déconnecté)
let p = await fresh({ 'mock-out': '1' })
await p.goto(URL, { waitUntil: 'networkidle0' }); await sleep(400)
let t = await text(p)
ok(/Mentions légales/.test(t) && /Confidentialité/.test(t) && /Conditions d’utilisation/.test(t), 'Connexion : les trois liens légaux sont là')
ok(/J’ai 15 ans ou plus/.test(t), 'Connexion : case « 15 ans et CGU »')
await p.type('input[type=email]', 'nouveau@exemple.fr')
await click(p, /^Recevoir un code$/); await sleep(300)
ok(/Coche la case/.test(await text(p)) && !(await p.$('.code-input')), 'Connexion : impossible de demander un code sans cocher')
await click(p, /^conditions d’utilisation$/, 'label a'); await sleep(300)
ok((await legalOpen(p)) === 'Conditions d’utilisation', 'Connexion : la page CGU s’ouvre par-dessus')
t = await text(p)
ok(/15 ans ou plus/.test(t) && /aucune valeur monétaire/.test(t) && /rharlegand@gmail\.com/.test(t), 'CGU : âge, signets, contact')
await click(p, /Retour/); await sleep(300)
ok(!(await legalOpen(p)) && (await p.$eval('input[type=email]', (i) => i.value)) === 'nouveau@exemple.fr', 'Retour : écran de connexion intact (adresse gardée)')
await p.click('label.consent input'); await click(p, /^Recevoir un code$/); await sleep(300)
ok(!!(await p.$('.code-input')), 'Case cochée : le code est demandé')
await p.type('.code-input', '123456'); await click(p, /^Entrer$/); await sleep(1200)
ok(!(await gateOpen(p)) && /Aujourd|Ta bibliothèque|Bibliothèque/.test(await text(p)), 'Nouveau compte : pas de seconde demande d’accord')
await p.close()

// 2. Compte existant sans accord
p = await fresh({ 'mock.terms': '0' })
await p.goto(URL + '#bibliotheque', { waitUntil: 'networkidle0' }); await sleep(800)
ok(await gateOpen(p), 'Compte existant : la fenêtre d’accord s’affiche')
ok(await p.evaluate(() => document.querySelector('dialog[open] .btn.primary')?.disabled === true), 'Accord : « Continuer » grisé tant que la case n’est pas cochée')
await p.keyboard.press('Escape'); await sleep(200)
ok(await gateOpen(p), 'Accord : Échap ne la ferme pas')
await p.evaluate(() => [...document.querySelectorAll('dialog[open] a')].find((a) => a.textContent === 'Confidentialité').click()); await sleep(400)
ok((await legalOpen(p)) === 'Politique de confidentialité' && !(await gateOpen(p)), 'Accord : le lien ouvre la politique (fenêtre masquée)')
t = await text(p)
ok(/2 ans/.test(t) && /Paris/.test(t) && /Cloudflare/.test(t) && /aucun cookie/i.test(t) && /CNIL/.test(t), 'Confidentialité : conservation, hébergement, Cloudflare, cookies, CNIL')
await click(p, /Retour/); await sleep(400)
ok(await gateOpen(p), 'Retour : la fenêtre d’accord revient')
await p.evaluate(() => document.querySelector('dialog[open] input[type=checkbox]').click()); await sleep(100)
await p.evaluate(() => document.querySelector('dialog[open] .btn.primary').click()); await sleep(500)
ok(!(await gateOpen(p)), 'Accord donné : la fenêtre se ferme')
await p.close()

// 3. Connecté : page légale par-dessus un onglet
p = await fresh({})
await p.goto(URL + '#bibliotheque', { waitUntil: 'networkidle0' }); await sleep(700)
ok(!(await gateOpen(p)), 'Compte à jour : aucune demande')
await p.goto(URL + '#profil', { waitUntil: 'networkidle0' }); await sleep(500)
await click(p, /^Mentions légales$/, '.legal-links a'); await sleep(400)
t = await text(p)
ok((await legalOpen(p)) === 'Mentions légales' && /Romain Harlegand/.test(t) && /GitHub, Inc\./.test(t) && /Supabase, Inc\./.test(t), 'Profil → mentions : éditeur et hébergeurs')
ok(await p.evaluate(() => !!document.querySelector('main') && location.hash === '#mentions'), 'L’appli reste montée dessous')
await click(p, /Retour/); await sleep(400)
ok(!(await legalOpen(p)) && (await p.evaluate(() => location.hash)) === '#profil' && /Réglages/.test(await text(p)), 'Retour : de nouveau sur le profil')
// lien direct (nouvel onglet)
const q = await fresh({})
await q.goto(URL + '#cgu', { waitUntil: 'networkidle0' }); await sleep(500)
ok((await legalOpen(q)) === 'Conditions d’utilisation', 'Lien direct #cgu : la page s’ouvre')
await click(q, /Retour/); await sleep(500)
ok(!(await legalOpen(q)) && /Aujourd/.test(await text(q)), 'Lien direct : « Retour » mène à l’appli')
await q.close()

// 4. Téléphone
await p.close()
p = await fresh({})
await p.emulate({ viewport: { width: 375, height: 812, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile' })
await p.goto(URL, { waitUntil: 'networkidle0' }); await sleep(500)
for (const h of ['mentions', 'confidentialite', 'cgu']) {
  await p.evaluate((h) => { location.hash = h }, h); await p.waitForSelector('.legal h1'); await sleep(300)
  ok(await p.evaluate(() => { const l = document.querySelector('.legal'); return l.scrollWidth <= l.clientWidth + 1 && document.documentElement.scrollWidth <= 376 }), `Téléphone : #${h} sans défilement horizontal`)
}
await p.screenshot({ path: '/tmp/e2e12-cgu-tel.png' })
await p.close()
const l = await fresh({ 'mock-out': '1' })
await l.emulate({ viewport: { width: 375, height: 812, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile' })
await l.goto(URL, { waitUntil: 'networkidle0' }); await sleep(400)
ok(await l.evaluate(() => document.documentElement.scrollWidth <= 376), 'Téléphone : écran de connexion sans débordement')
await l.screenshot({ path: '/tmp/e2e12-login-tel.png', fullPage: true })

console.log(out.join('\n'))
console.log(errors.length ? 'ERREURS JS :\n' + errors.join('\n') : 'Aucune erreur JS')
console.log(`${out.filter((x) => x.startsWith('OK')).length}/${out.length}`)
await browser.close()
