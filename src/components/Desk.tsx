import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Trinket, TRINKETS, trinketSize, type Pose, type TrinketHandle } from './Trinket'
import { desk, useDesk, type Placement } from '../lib/trinkets/desk'
import { fractionOn, hopVelocity, pointOn, stepFall, stepSlide, throwVelocity, type Body, type Surface } from '../lib/trinkets/physics'
import { useStore } from '../lib/store'
import { itemOf } from '../lib/trinkets/variants'

/* Les objets libres : un calque au-dessus de l'appli, qui ne capte les clics que sur les objets.
   Les objets tombent, rebondissent et se posent sur les PERCHOIRS : les éléments marqués data-perch
   (barre de navigation, zones comme la carte des missions, la pile, les livres). Jamais sur un texte ni un bouton.

   Une fois posé, un objet est accroché à son perchoir par une clé et une position relative (0 à 1) :
   il suit l'élément quand la page défile ou change de taille. S'il est posé sur un élément fixe
   (barre de navigation), il est positionné en fixed et visible sur tous les onglets ; sinon il est
   positionné dans la page (absolute), et le défilement le déplace sans calcul ni décalage.
   Si son perchoir disparaît (livre retiré, filtre, mise en page mobile), il retombe sur ce qu'il y a dessous.

   Le chat, lui, ne reste pas en place :
   - réveillé (yeux ouverts, il cligne), il change souvent de place : il choisit un autre perchoir visible,
     de préférence loin, et s'y rend en marchant puis en sautant, d'étape en étape si c'est trop loin pour un saut.
     Arrivé, il reste debout un instant puis se couche ;
   - couché sans rien faire un moment, il s'endort (yeux fermés, tête baissée) ; il se réveille de lui-même
     au bout d'un moment, ou dès qu'on le touche ou qu'on fait défiler la page ;
   - quand on fait défiler, il tourne la tête dans le sens du défilement ; si son perchoir sort de l'écran,
     il revient une fois le défilement arrêté (il tombe du haut, ou bondit du bas, sur un perchoir visible).
   - quand on change d'onglet, il nous suit : il entre par le haut ou par un côté et saute sur un perchoir
     de la nouvelle page. Posé sur la barre de navigation, il est déjà sur tous les onglets : il reste là.
   C'est le mode « Baladeur » (par défaut). En mode « Immobile » (réglage de la boutique, par exemplaire),
   il reste où on le pose : il cligne, regarde autour de lui, dort, mais ne se déplace pas tout seul.
   Rien de tout ça si l'appareil demande moins d'animations. */

const GRACE = 1500 // ms à attendre qu'un perchoir apparaisse (chargement des livres) avant de laisser tomber l'objet
const SOL = '@sol'

const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 8 && r.height > 0 }

function findPerch(key: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-perch="${CSS.escape(key)}"]`)) if (visible(el)) return el
  return null
}

function floorSurface(): Surface { return { key: SOL, x0: 0, x1: window.innerWidth, y: window.innerHeight, fixed: true } }

function surfaceOf(el: HTMLElement): Surface | null {
  const r = el.getBoundingClientRect()
  if (r.width <= 8 || r.height <= 0) return null
  const key = el.dataset.perch!
  const fixed = el.hasAttribute('data-perch-fixed')
  // « floor » : on se pose à l'intérieur, sur le fond (la planche d'une étagère, le sol de la pile).
  if (el.hasAttribute('data-perch-floor')) {
    const x0 = r.left + el.clientLeft + 4
    return { key, fixed, x0, x1: x0 + el.clientWidth - 8, y: r.top + el.clientTop + el.clientHeight }
  }
  return { key, fixed, x0: r.left + 4, x1: r.right - 4, y: r.top }
}

function allSurfaces(onlyFixed: boolean): Surface[] {
  const out: Surface[] = []
  for (const el of document.querySelectorAll<HTMLElement>('[data-perch]')) {
    if (onlyFixed && !el.hasAttribute('data-perch-fixed')) continue
    const s = surfaceOf(el)
    if (s && s.y > -40 && s.y < window.innerHeight + 4) out.push(s)
  }
  return out
}

type Mode = 'wait' | 'rest' | 'fall' | 'drag' | 'away'

const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const WALK = [40, 58] // px/s, promenade
const RUN = [75, 100] // px/s, quand il va quelque part
const NEXT = [5000, 13000] // ms entre deux envies de bouger, réveillé
const DOZE = [35000, 80000] // ms couché sans rien faire avant de s'endormir
const NAP = [15000, 35000] // ms de sommeil avant de se réveiller de lui-même
const REACH = { dx: 440, up: 270, down: 460 } // portée d'un saut
const STEP_MIN = 60 // px : un saut intermédiaire plus court ne vaut pas la peine (livres voisins…)
/** Un perchoir dont le dessus est à l'écran, avec la place de s'y tenir. */
const onScreen = (s: Surface, h: number) => s.y > h * 0.6 && s.y < window.innerHeight - 2

/** `id` : l'exemplaire (« obj-chat », « obj-chat#2 »…) ; `variant` : sa couleur. */
/** `roam` : chat en mode « Baladeur ». */
function Free({ id, variant, route, placement, slot, loading, roam }: { id: string; variant?: string; route: string; placement: Placement | undefined; slot: number; loading: boolean; roam: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const face = useRef<HTMLDivElement>(null)
  const poke = useRef<TrinketHandle>(null)
  const { w, h } = trinketSize(itemOf(id))
  const cat = itemOf(id) === 'obj-chat'
  const R = useRef({
    mode: 'wait' as Mode,
    body: { x: 0, y: 0, vx: 0, vy: 0, w } as Body,
    key: '', fx: 0.5, el: null as HTMLElement | null, slide: 0,
    spawn: false, since: performance.now(), lastPos: '',
    press: null as null | { x: number; y: number; gx: number; gy: number; pid: number },
    samples: [] as { x: number; y: number; t: number }[], tilt: 0,
    // le chat
    pose: 'loaf' as Pose, walk: null as null | { to: number; v: number },
    trip: null as null | { key: string; fx: number; hops: number },
    next: performance.now() + rnd(2500, 7000), settle: 0, asleep: false,
    active: performance.now(), doze: rnd(DOZE[0], DOZE[1]),
    scrolled: 0, scrollY: window.scrollY, landed: 0, follow: 0,
    glance: performance.now() + rnd(3000, 8000), glancing: false, arrive: 0,
  })
  const live = useRef({ route, placement, slot, loading, roam })
  live.current = { route, placement, slot, loading, roam }

  const write = (x: number, y: number, fixed: boolean) => {
    const el = box.current
    if (!el) return
    const left = x - w / 2 + (fixed ? 0 : window.scrollX), top = y - h + (fixed ? 0 : window.scrollY)
    const pos = `${fixed ? 'f' : 'a'}${left.toFixed(1)},${top.toFixed(1)}`
    if (pos === R.current.lastPos) return
    R.current.lastPos = pos
    el.style.position = fixed ? 'fixed' : 'absolute'
    el.style.transform = `translate3d(${left.toFixed(1)}px,${top.toFixed(1)}px,0)`
  }

  const squash = (impact: number) => {
    const k = Math.min(1, impact / 1800)
    inner.current?.animate([
      { transform: 'scale(1,1)' }, { transform: `scale(${1 + 0.16 * k},${1 - 0.22 * k})` },
      { transform: `scale(${1 - 0.05 * k},${1 + 0.06 * k})` }, { transform: 'scale(1,1)' },
    ], { duration: 360, easing: 'ease-out' })
  }

  const setPose = (p: Pose) => {
    if (!cat || R.current.pose === p) return
    R.current.pose = p
    poke.current?.pose?.(p)
  }
  /** Toute activité repousse l'endormissement ; s'il dormait, il se réveille. */
  const wake = () => {
    const r = R.current
    r.active = performance.now(); r.doze = rnd(DOZE[0], DOZE[1])
    if (r.asleep) { r.asleep = false; poke.current?.sleep?.(false) }
  }
  /** Le dessin regarde à droite ; -1 le retourne. */
  const look = (dir: number) => { if (cat && dir && face.current) face.current.style.transform = dir < 0 ? 'scaleX(-1)' : '' }

  /** Lâche l'objet depuis sa position actuelle (en coordonnées de la fenêtre). */
  const fall = (vx = 0, vy = 0, ignore?: { key: string; y: number }, soft = false) => {
    const r = R.current
    r.mode = 'fall'; r.el = null; r.slide = 0; r.walk = null; r.settle = 0
    r.body.vx = vx; r.body.vy = vy; r.body.ignore = ignore; r.body.soft = soft
    setPose('air')
  }

  /** Saute depuis la position actuelle vers un point d'une surface. */
  const hop = (tx: number, ty: number) => {
    const r = R.current
    const dx = tx - r.body.x, dy = ty - r.body.y
    const v = hopVelocity(dx, dy, Math.max(0.42, Math.min(0.7, 0.36 + Math.hypot(dx, dy) / 1500)))
    look(Math.sign(dx))
    // Le perchoir de départ est ignoré jusqu'à ce qu'il soit passé dessous : sans ça, un saut vers le bas
    // (qui commence par une petite impulsion vers le haut) retombait sur place.
    fall(v.vx, v.vy, r.key ? { key: r.key, y: r.body.y } : undefined, true)
  }

  /** Les perchoirs visibles où le chat pourrait aller, sauf celui où il est. */
  const elsewhere = () => allSurfaces(false).filter((s) => s.key !== R.current.key && s.x1 - s.x0 > w * 0.7 && onScreen(s, h))

  /** D'où sauter sur `s` pour atteindre la surface `t` vers `tx`, et où exactement atterrir.
      Plus bas : il saute par-dessus le bord, et vise un point qui n'est pas sous son perchoir de départ
      (sinon il faudrait le traverser). Renvoie null si c'est hors de portée. */
  const launchFrom = (s: Surface, t: Surface, tx: number): { lx: number; tx: number } | null => {
    const dy = t.y - s.y
    let x = tx, lx: number
    if (dy > 30) {
      const lo = s.x0 - w * 0.6, hi = s.x1 + w * 0.6
      if (x > lo && x < hi) {
        const ok = [lo, hi].filter((c) => c >= t.x0 + 6 && c <= t.x1 - 6)
        if (!ok.length) return null
        x = ok.reduce((a, c) => (Math.abs(c - tx) < Math.abs(a - tx) ? c : a))
      }
      lx = pointOn(x < s.x0 ? 0.03 : 0.97, s)
    } else lx = pointOn(Math.max(0.08, Math.min(0.92, fractionOn(x, s))), s)
    const dx = x - lx
    return Math.abs(dx) < REACH.dx && dy > -REACH.up && dy < REACH.down && Math.abs(dx) + Math.abs(dy) > 24 ? { lx, tx: x } : null
  }

  const walkTo = (to: number, s: Surface, v: number) => {
    const r = R.current
    r.walk = { to, v }; r.settle = 0
    look(Math.sign(pointOn(to, s) - r.body.x))
    setPose('walk')
  }

  /** Une étape du trajet vers le perchoir choisi : marcher jusqu'au point d'appel, puis sauter
      (directement si c'est à portée, sinon vers le perchoir intermédiaire qui rapproche le plus). */
  const tripStep = (s: Surface) => {
    const r = R.current, trip = r.trip!
    if (s.key === trip.key) { r.trip = null; walkTo(trip.fx, s, rnd(WALK[0], WALK[1])); return }
    const goal = allSurfaces(false).find((x) => x.key === trip.key)
    if (!goal || !onScreen(goal, h) || trip.hops > 6) { r.trip = null; r.settle = performance.now() + rnd(500, 1400); return }
    const gx = pointOn(trip.fx, goal)
    let to: { t: Surface; tx: number; lx: number } | null = null
    const direct = launchFrom(s, goal, gx)
    if (direct) to = { t: goal, ...direct }
    else {
      // étape intermédiaire : un perchoir à portée qui rapproche vraiment du but, et un vrai saut
      const far = Math.hypot(gx - r.body.x, goal.y - s.y)
      const steps = elsewhere().flatMap((t) => {
        const j = launchFrom(s, t, pointOn(Math.max(0.12, Math.min(0.88, fractionOn(gx, t))), t))
        if (!j || Math.abs(j.tx - j.lx) + Math.abs(t.y - s.y) < STEP_MIN) return []
        const d = Math.hypot(gx - j.tx, goal.y - t.y)
        return d < far - 80 ? [{ t, ...j, d }] : []
      }).sort((p, q) => p.d - q.d)
      if (steps.length) to = steps[Math.random() < 0.7 || steps.length === 1 ? 0 : 1]
    }
    if (!to) {
      // rien à portée : il va au bout du perchoir, du côté de là où il voulait aller, et s'arrête
      r.trip = null
      walkTo(gx < r.body.x ? 0.08 : 0.92, s, rnd(WALK[0], WALK[1]))
      return
    }
    if (Math.abs(to.lx - r.body.x) > 10) { walkTo(fractionOn(to.lx, s), s, rnd(RUN[0], RUN[1])); return }
    trip.hops++
    hop(to.tx, to.t.y)
  }

  /** Une envie de bouger : partir vers un autre perchoir (le plus souvent), longer le sien, ou rester là. */
  const wander = (s: Surface) => {
    const r = R.current
    const roll = Math.random()
    if (roll < 0.62) {
      const all = elsewhere().filter((t) => Math.abs(pointOn(0.5, t) - r.body.x) + Math.abs(t.y - s.y) > 120)
      if (all.length) {
        // plutôt loin : poids qui croît avec la distance
        const wts = all.map((t) => Math.pow(40 + Math.hypot(pointOn(0.5, t) - r.body.x, t.y - s.y), 0.8))
        let k = Math.random() * wts.reduce((a, b) => a + b, 0), i = 0
        while (k > wts[i] && i < all.length - 1) k -= wts[i++]
        r.trip = { key: all[i].key, fx: rnd(0.15, 0.85), hops: 0 }
        tripStep(s)
        return
      }
    }
    const len = s.x1 - s.x0
    if (roll < 0.92 && len > 70) {
      // une vraie promenade : au moins un tiers du perchoir
      const min = Math.max(70, len * 0.35)
      const opts = [rnd(0.06, 0.94), rnd(0.06, 0.94), r.fx < 0.5 ? rnd(0.7, 0.94) : rnd(0.06, 0.3)]
      const to = opts.find((f) => Math.abs(pointOn(f, s) - r.body.x) >= min) ?? opts[2]
      walkTo(to, s, rnd(WALK[0], WALK[1]))
    } else if (r.pose !== 'loaf') r.settle = performance.now() + rnd(500, 1400)
  }

  /** Le perchoir est sorti de l'écran après un défilement : le chat revient sur un perchoir visible. */
  const comeBack = (from: Surface) => {
    const r = R.current
    const targets = elsewhere()
    if (!targets.length) return
    r.trip = null; wake()
    const t = targets[Math.floor(Math.random() * targets.length)]
    const tx = pointOn(rnd(0.2, 0.8), t)
    if (from.y <= h * 0.6) {
      // il était au-dessus de l'écran : il saute du haut
      r.body.x = tx + rnd(-30, 30); r.body.y = 0
      look(Math.random() < 0.5 ? -1 : 1)
      fall(rnd(-60, 60), 80, undefined, true)
    } else {
      // il était en dessous : il bondit depuis le bas
      r.body.x = Math.max(w / 2, Math.min(window.innerWidth - w / 2, tx + rnd(-90, 90))); r.body.y = window.innerHeight + 6
      hop(tx, t.y)
    }
  }

  /** Changement d'onglet : il disparaît de l'ancienne page, puis entre dans la nouvelle (voir le mode 'away'). */
  const arrive = () => {
    const r = R.current
    r.mode = 'away'; r.walk = null; r.trip = null; r.settle = 0; r.slide = 0; r.el = null
    r.arrive = performance.now() + rnd(350, 800); r.since = performance.now()
    if (box.current) box.current.style.opacity = '0'
  }
  /** Entre dans la page : par le haut, ou par un côté en bondissant vers un perchoir. */
  const enter = (t: Surface) => {
    const r = R.current
    const tx = pointOn(rnd(0.15, 0.85), t)
    r.key = ''; wake()
    if (box.current) box.current.style.opacity = '1'
    const way = Math.random()
    if (way < 0.4) {
      r.body.x = Math.max(w / 2, Math.min(window.innerWidth - w / 2, tx + rnd(-50, 50))); r.body.y = -4
      look(Math.random() < 0.5 ? -1 : 1)
      fall(rnd(-60, 60), 120, undefined, true)
    } else {
      const left = way < 0.7
      r.body.x = left ? -w / 2 - 4 : window.innerWidth + w / 2 + 4
      r.body.y = Math.max(h + 30, Math.min(window.innerHeight - 20, t.y + rnd(-60, 120)))
      hop(tx, t.y)
      r.body.enter = true
    }
  }

  const spawn = () => {
    const r = R.current
    const nav = findPerch('nav')
    const s = nav ? surfaceOf(nav) : null
    const n = Math.max(1, live.current.slot + 1)
    const x = s ? pointOn(Math.min(0.92, 0.12 + live.current.slot * 0.2), s) : (window.innerWidth * n) / 6
    r.body.x = x; r.body.y = -20
    r.spawn = true
    if (box.current) box.current.style.opacity = '1'
    fall(0, 200)
  }

  const land = (s: Surface) => {
    const r = R.current
    r.mode = 'rest'; r.spawn = false
    r.key = s.key; r.fx = fractionOn(r.body.x, s)
    r.el = s.key === SOL ? null : findPerch(s.key)
    r.slide = r.body.soft ? 0 : r.body.vx * 0.6
    r.body.vx = 0; r.body.soft = false
    const now = performance.now()
    r.landed = now
    if (cat) {
      // retombé sur ses pattes : debout, puis il continue son trajet ou se couche
      setPose('stand'); wake()
      if (r.trip) r.next = now + rnd(250, 700)
      else { r.settle = now + rnd(900, 2200); r.next = now + rnd(NEXT[0], NEXT[1]) }
    }
    desk.place(id, { key: s.key, fx: r.fx, route: s.fixed && s.key !== SOL ? null : live.current.route })
  }

  // Ranger tout (placement retiré) : l'objet retombe sur la barre de navigation.
  useEffect(() => {
    const r = R.current
    if (!placement && r.mode !== 'drag' && !r.spawn) spawn()
    else if (placement && r.mode === 'wait') { r.key = placement.key; r.fx = placement.fx; r.since = performance.now() }
  }, [placement]) // eslint-disable-line react-hooks/exhaustive-deps

  // Changement d'onglet : un objet posé sur un perchoir absent laisse le temps à la page de s'afficher.
  useEffect(() => { R.current.since = performance.now() }, [route])

  // Chat baladeur : il nous suit d'un onglet à l'autre (sauf posé sur la barre de navigation, déjà partout).
  const first = useRef(true)
  useEffect(() => {
    const wasFirst = first.current
    first.current = false
    const r = R.current, p = live.current.placement
    if (!cat || !roam || still() || r.mode === 'drag' || !p || p.route === null) return
    if (wasFirst ? p.route !== route : true) arrive()
  }, [route]) // eslint-disable-line react-hooks/exhaustive-deps

  // Passé en « Immobile » : il abandonne son trajet.
  useEffect(() => { if (!roam) R.current.trip = null }, [roam])

  // Défilement : le chat se réveille et tourne la tête vers où l'on va (bas ou haut), puis la ramène à l'arrêt.
  useEffect(() => {
    if (!cat) return
    let back = 0
    const onScroll = () => {
      const r = R.current, now = performance.now()
      const dy = window.scrollY - r.scrollY
      r.scrollY = window.scrollY; r.scrolled = now
      if (!dy || still() || r.mode === 'drag') return
      wake()
      poke.current?.look?.(Math.sign(dy))
      clearTimeout(back)
      back = window.setTimeout(() => poke.current?.look?.(0), 650)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); clearTimeout(back) }
  }, [cat])

  useEffect(() => {
    const r = R.current
    let raf = 0, last = performance.now()
    const frame = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000)
      last = t
      if (r.mode === 'away' && t > r.arrive) {
        const spots = allSurfaces(false).filter((x) => !x.fixed && x.x1 - x.x0 > w * 0.7 && onScreen(x, h))
        if (spots.length) enter(spots[Math.floor(Math.random() * spots.length)])
        else if (t - r.since > GRACE + 800 && !live.current.loading) { if (box.current) box.current.style.opacity = '1'; spawn() } // page sans perchoir : la barre
        else r.arrive = t + 200
      }
      if (r.mode === 'wait' || r.mode === 'rest') {
        let s: Surface | null = null
        if (r.key === SOL) s = floorSurface()
        else if (r.key) {
          if (!r.el || !r.el.isConnected || !visible(r.el)) r.el = findPerch(r.key)
          s = r.el ? surfaceOf(r.el) : null
        }
        if (s) {
          if (r.mode === 'wait') { r.mode = 'rest'; if (box.current) box.current.style.opacity = '1' }
          if (r.walk && r.mode === 'rest') {
            const x0 = pointOn(r.fx, s), tx = pointOn(r.walk.to, s), step = r.walk.v * dt
            if (Math.abs(tx - x0) <= step) {
              r.fx = r.walk.to; r.walk = null
              setPose('stand'); wake()
              if (r.trip) r.next = t + rnd(120, 380)
              else { r.settle = t + rnd(1200, 3200); r.next = t + rnd(NEXT[0], NEXT[1]) }
              desk.place(id, { key: r.key, fx: r.fx, route: s.fixed && s.key !== SOL ? null : live.current.route })
            } else r.fx = fractionOn(x0 + Math.sign(tx - x0) * step, s)
          }
          let x = pointOn(r.fx, s)
          if (r.slide) {
            const g = stepSlide(x, r.slide, dt, s)
            x = g.x; r.slide = g.vx
            if (g.off) { r.body.x = x; r.body.y = s.y; fall(r.slide, 0, { key: s.key, y: s.y }) }
            else { r.fx = fractionOn(x, s); if (!r.slide) desk.place(id, { key: r.key, fx: r.fx, route: s.fixed && s.key !== SOL ? null : live.current.route }) }
          }
          if (r.mode === 'rest') {
            r.body.x = x; r.body.y = s.y; write(x, s.y, s.fixed)
            if (cat && !r.press && !r.slide && !document.hidden && !still()) {
              const seen = onScreen(s, h) || s.key === SOL
              const roaming = live.current.roam
              // couché et réveillé : il regarde de temps en temps en haut ou en bas, ou se retourne (Immobile)
              if (r.pose === 'loaf' && !r.asleep && !r.walk && t > r.glance && t - r.scrolled > 1200) {
                if (r.glancing) { poke.current?.look?.(0); r.glancing = false; r.glance = t + rnd(3500, 9000) }
                else if (!roaming && Math.random() < 0.25) { look(face.current?.style.transform ? 1 : -1); r.glance = t + rnd(3500, 9000) }
                else { poke.current?.look?.(Math.random() < 0.5 ? -1 : 1); r.glancing = true; r.glance = t + rnd(900, 1700) }
              }
              if (!roaming) {
                // Immobile : il se couche, s'endort, se réveille, mais ne part jamais
                r.follow = 0
                if (!r.walk) {
                  if (r.settle && t > r.settle) { r.settle = 0; setPose('loaf'); r.active = t }
                  if (r.asleep && t > r.next) { wake(); r.next = t + rnd(NEXT[0], NEXT[1]) }
                  else if (!r.asleep && !r.settle && r.pose === 'loaf' && t - r.active > r.doze) {
                    r.asleep = true; poke.current?.sleep?.(true); r.glancing = false
                    r.next = t + rnd(NAP[0], NAP[1])
                  }
                }
              } else if (!seen) {
                // laissé derrière par le défilement : il revient, un peu après l'arrêt du défilement
                if (r.scrolled > r.landed && t - r.scrolled > 450) {
                  if (!r.follow) r.follow = t + rnd(500, 1800)
                  else if (t > r.follow) { r.follow = 0; r.walk = null; comeBack(s) }
                }
              } else {
                r.follow = 0
                if (!r.walk) {
                  if (r.settle && t > r.settle) {
                    r.settle = 0; setPose('loaf'); r.active = t
                    // une fois sur quatre, il se couche pour une sieste plutôt que de repartir
                    if (Math.random() < 0.25) { r.doze = rnd(5000, 14000); r.next = t + r.doze + 1500 }
                  }
                  if (t > r.next) {
                    if (r.trip) { r.next = t + rnd(NEXT[0], NEXT[1]); tripStep(s) }
                    else if (r.asleep) { wake(); r.next = t + rnd(1500, 3000) } // il se réveille, regarde, puis bouge
                    else { r.next = t + rnd(NEXT[0], NEXT[1]); wander(s) }
                  } else if (!r.asleep && !r.trip && !r.settle && r.pose === 'loaf' && t - r.active > r.doze) {
                    r.asleep = true; poke.current?.sleep?.(true); r.glancing = false
                    r.next = t + rnd(NAP[0], NAP[1])
                  }
                }
              }
            }
          }
        } else if (r.mode === 'rest' || (performance.now() - r.since > GRACE && !live.current.loading)) {
          // Le perchoir a disparu : l'objet tombe depuis là où il était (ou depuis le haut s'il n'a jamais été vu).
          if (r.mode === 'wait') { r.body.x = window.innerWidth * (0.3 + 0.1 * live.current.slot); r.body.y = -20 }
          if (box.current) box.current.style.opacity = '1'
          fall()
        }
      }
      if (r.mode === 'fall') {
        const res = stepFall(r.body, dt, allSurfaces(r.spawn), window.innerWidth, floorSurface())
        if (res.kind !== 'fall') squash(res.impact)
        if (res.kind === 'land') land(res.on)
        write(r.body.x, r.body.y, true)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- prise en main : un clic fait réagir l'objet, un glissement l'emporte, un lâcher le lance ---- */
  const footOnScreen = () => ({ x: R.current.body.x, y: R.current.body.y })
  const onDown = (e: React.PointerEvent) => {
    if (e.button > 0) return
    e.preventDefault(); e.stopPropagation()
    box.current!.setPointerCapture(e.pointerId)
    const f = footOnScreen()
    R.current.press = { x: e.clientX, y: e.clientY, gx: e.clientX - f.x, gy: e.clientY - f.y, pid: e.pointerId }
  }
  const onMove = (e: React.PointerEvent) => {
    const r = R.current, p = r.press
    if (!p || p.pid !== e.pointerId) return
    if (r.mode !== 'drag') {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return
      r.mode = 'drag'; r.el = null; r.slide = 0; r.spawn = false; r.samples = []; r.walk = null; r.trip = null
      setPose('air'); wake()
      box.current!.classList.add('held')
      document.body.classList.add('holding-trinket')
    }
    r.body.x = e.clientX - p.gx; r.body.y = e.clientY - p.gy
    r.samples.push({ x: e.clientX, y: e.clientY, t: performance.now() })
    if (r.samples.length > 12) r.samples.shift()
    const v = throwVelocity(r.samples)
    r.tilt += (Math.max(-20, Math.min(20, v.vx / 70)) - r.tilt) * 0.3
    if (inner.current) inner.current.style.rotate = `${r.tilt.toFixed(1)}deg`
    write(r.body.x, r.body.y, true)
  }
  const release = (e: React.PointerEvent, cancelled: boolean) => {
    const r = R.current, p = r.press
    if (!p || p.pid !== e.pointerId) return
    r.press = null
    if (r.mode === 'drag') {
      box.current!.classList.remove('held')
      document.body.classList.remove('holding-trinket')
      r.tilt = 0
      if (inner.current) inner.current.style.rotate = ''
      const v = cancelled ? { vx: 0, vy: 0 } : throwVelocity(r.samples, performance.now())
      fall(v.vx, v.vy)
    } else if (!cancelled) { wake(); poke.current?.poke() }
  }

  return (
    <div ref={box} className="free-obj" style={{ width: w, height: h, opacity: 0 }} data-obj={id}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={(e) => release(e, false)} onPointerCancel={(e) => release(e, true)}
      onContextMenu={(e) => e.preventDefault()}>
      <div ref={inner} className="free-inner"><div ref={face} className="free-face"><Trinket id={itemOf(id)} variant={variant} copy={id} ref={poke} /></div></div>
    </div>
  )
}

/** Le calque des objets sortis, posé dans <body>. */
export default function Desk({ route }: { route: string }) {
  const st = useStore()
  const d = useDesk()
  const ids = d.out.filter((id) => TRINKETS[itemOf(id)] && st.owned.has(id))
  return createPortal(
    <>
      {ids.map((id, i) => {
        const p = d.place[id]
        const roam = itemOf(id) === 'obj-chat' && !d.calm.includes(id)
        // posé dans un autre onglet : caché… sauf le chat baladeur, qui nous suit
        if (p && p.route !== null && p.route !== route && (!roam || still())) return null
        return <Free key={id} id={id} variant={st.variants[id]} route={route} placement={p} slot={i} loading={st.loading} roam={roam} />
      })}
    </>,
    document.body,
  )
}
