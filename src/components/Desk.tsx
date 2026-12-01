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
   - de temps en temps il se lève, marche le long de son perchoir ou saute sur un perchoir voisin visible ;
   - quand on fait défiler la page, il lève la tête ; si son perchoir sort de l'écran, il revient
     une fois le défilement arrêté (il tombe du haut, ou bondit du bas, sur un perchoir visible).
   Posé sur la barre de navigation, il est toujours à l'écran : il ne suit pas, il se promène seulement.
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

type Mode = 'wait' | 'rest' | 'fall' | 'drag'

const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const WALK = [38, 56] // px/s
const NEXT = [12000, 35000] // ms entre deux envies de bouger
/** Un perchoir dont le dessus est à l'écran, avec la place de s'y tenir. */
const onScreen = (s: Surface, h: number) => s.y > h * 0.6 && s.y < window.innerHeight - 2

/** `id` : l'exemplaire (« obj-chat », « obj-chat#2 »…) ; `variant` : sa couleur. */
function Free({ id, variant, route, placement, slot, loading }: { id: string; variant?: string; route: string; placement: Placement | undefined; slot: number; loading: boolean }) {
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
    next: performance.now() + rnd(4000, 12000), scrolled: 0, landed: 0, alerted: 0, follow: 0,
  })
  const live = useRef({ route, placement, slot, loading })
  live.current = { route, placement, slot, loading }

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
  /** Le dessin regarde à droite ; -1 le retourne. */
  const look = (dir: number) => { if (cat && dir && face.current) face.current.style.transform = dir < 0 ? 'scaleX(-1)' : '' }

  /** Lâche l'objet depuis sa position actuelle (en coordonnées de la fenêtre). */
  const fall = (vx = 0, vy = 0, ignore?: { key: string; y: number }, soft = false) => {
    const r = R.current
    r.mode = 'fall'; r.el = null; r.slide = 0; r.walk = null
    r.body.vx = vx; r.body.vy = vy; r.body.ignore = ignore; r.body.soft = soft
    setPose('air')
  }

  /** Saute depuis la position actuelle vers un point d'une surface. */
  const hop = (tx: number, ty: number) => {
    const r = R.current
    const dx = tx - r.body.x, dy = ty - r.body.y
    const v = hopVelocity(dx, dy, Math.max(0.42, Math.min(0.7, 0.36 + Math.hypot(dx, dy) / 1500)))
    look(Math.sign(dx))
    fall(v.vx, v.vy, undefined, true)
  }

  /** Les perchoirs visibles où le chat pourrait aller, sauf celui où il est. */
  const elsewhere = () => allSurfaces(false).filter((s) => s.key !== R.current.key && s.x1 - s.x0 > w * 0.7 && onScreen(s, h))

  /** Une envie de bouger : marcher le long du perchoir, sauter sur un voisin, ou rien (il dort). */
  const wander = (s: Surface) => {
    const r = R.current
    const x = r.body.x, len = s.x1 - s.x0
    const roll = Math.random()
    if (roll < 0.3) {
      const near = elsewhere().map((t) => ({ t, tx: pointOn(rnd(0.15, 0.85), t) }))
        .filter(({ t, tx }) => Math.abs(tx - x) < 380 && t.y - s.y > -240 && t.y - s.y < 380 && Math.abs(tx - x) + Math.abs(t.y - s.y) > 40)
      if (near.length) { const n = near[Math.floor(Math.random() * near.length)]; hop(n.tx, n.t.y); return }
    }
    if (roll < 0.85 && len > 60) {
      let to = rnd(0.06, 0.94)
      if (Math.abs(pointOn(to, s) - x) < 30) to = r.fx < 0.5 ? rnd(0.6, 0.94) : rnd(0.06, 0.4)
      r.walk = { to, v: rnd(WALK[0], WALK[1]) }
      look(Math.sign(pointOn(to, s) - x))
      setPose('walk')
    }
  }

  /** Le perchoir est sorti de l'écran après un défilement : le chat revient sur un perchoir visible. */
  const comeBack = (from: Surface) => {
    const r = R.current
    const targets = elsewhere()
    if (!targets.length) return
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
    r.landed = performance.now()
    r.next = r.landed + rnd(NEXT[0], NEXT[1])
    setPose('loaf')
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

  // Défilement : le chat lève la tête (pas plus d'une fois toutes les quelques secondes) et retient l'instant.
  useEffect(() => {
    if (!cat) return
    const onScroll = () => {
      const r = R.current, now = performance.now()
      r.scrolled = now
      if (r.mode === 'rest' && !r.walk && now - r.alerted > 9000 && !still()) { r.alerted = now; poke.current?.poke() }
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [cat])

  useEffect(() => {
    const r = R.current
    let raf = 0, last = performance.now()
    const frame = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000)
      last = t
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
              setPose('loaf')
              r.next = t + rnd(NEXT[0], NEXT[1])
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
              if (!seen) {
                // laissé derrière par le défilement : il revient, un peu après l'arrêt du défilement
                if (r.scrolled > r.landed && t - r.scrolled > 450) {
                  if (!r.follow) r.follow = t + rnd(500, 1800)
                  else if (t > r.follow) { r.follow = 0; r.walk = null; comeBack(s) }
                }
              } else {
                r.follow = 0
                if (!r.walk && t > r.next) { r.next = t + rnd(NEXT[0], NEXT[1]); wander(s) }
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
      r.mode = 'drag'; r.el = null; r.slide = 0; r.spawn = false; r.samples = []; r.walk = null
      setPose('air')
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
    } else if (!cancelled) poke.current?.poke()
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
        if (p && p.route !== null && p.route !== route) return null // posé dans un autre onglet
        return <Free key={id} id={id} variant={st.variants[id]} route={route} placement={p} slot={i} loading={st.loading} />
      })}
    </>,
    document.body,
  )
}
