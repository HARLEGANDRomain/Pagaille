import { useEffect, useRef } from 'react'
import { Trinket, trinketSize, type TrinketHandle } from './Trinket'
import { useDesk } from '../lib/trinkets/desk'
import { useStore } from '../lib/store'
import { itemOf } from '../lib/trinkets/variants'

/* Pendant la lecture, le bureau (components/Desk.tsx) est masqué : le chat sorti vient faire un tour dans la scène.
   Il entre par un bord, marche en bas de l'écran jusqu'à un côté (jamais au milieu, là où sont le chrono
   et les boutons), s'arrête, se couche et finit par s'endormir. Il change parfois de place, puis repart
   par où il est venu ; s'il dort, il se réveille d'abord.
   Les visites sont rares et lentes : la scène doit rester calme. Un clic le fait réagir, comme sur le bureau.
   Si l'appareil demande moins d'animations, ou si le chat est en mode « Immobile », il est simplement couché dans un coin. */

const H = 64
const SPEED = 40 // px/s
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

type Phase = 'away' | 'in' | 'stay' | 'waking' | 'out'

export default function SceneCat({ active }: { active: boolean }) {
  const st = useStore()
  const d = useDesk()
  const copy = d.out.find((id) => itemOf(id) === 'obj-chat' && st.owned.has(id))
  if (!copy) return null
  return <Visitor key={copy} copy={copy} variant={st.variants[copy]} active={active} calm={d.calm.includes(copy)} />
}

function Visitor({ copy, variant, active, calm }: { copy: string; variant?: string; active: boolean; calm: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const face = useRef<HTMLDivElement>(null)
  const cat = useRef<TrinketHandle>(null)
  const { w } = trinketSize('obj-chat', H)
  const live = useRef(active)
  live.current = active

  useEffect(() => {
    const el = box.current!
    const W = () => window.innerWidth
    /** Un point d'un des deux côtés de l'écran (centre du chat). */
    const spot = (side: number) => {
      const lo = w / 2 + 8, hi = W() - w / 2 - 8
      return side < 0 ? rnd(lo, Math.max(lo, W() * 0.3)) : rnd(Math.min(hi, W() * 0.7), hi)
    }
    const outside = (side: number) => (side < 0 ? -w : W() + w)
    const S = { phase: 'away' as Phase, x: -w, to: 0, side: -1, until: performance.now() + rnd(10000, 30000), ends: 0, shift: 0, sit: 0, doze: 0, asleep: false, then: 'out' as Phase }
    const sleep = (b: boolean) => { S.asleep = b; cat.current?.sleep?.(b) }
    const put = () => { el.style.transform = `translate3d(${(S.x - w / 2).toFixed(1)}px,0,0)` }
    const look = (dir: number) => { if (face.current) face.current.style.transform = dir < 0 ? 'scaleX(-1)' : '' }
    const walkTo = (to: number, phase: Phase) => { S.to = to; S.phase = phase; look(Math.sign(to - S.x)); cat.current?.pose?.('walk') }

    if (calm || matchMedia('(prefers-reduced-motion:reduce)').matches) { S.x = spot(-1); put(); return }
    put()

    let raf = 0, last = performance.now()
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      if (S.phase === 'away') {
        if (t > S.until && live.current && !document.hidden) {
          S.side = Math.random() < 0.5 ? -1 : 1
          S.x = outside(S.side)
          S.ends = t + rnd(90000, 240000)
          walkTo(spot(S.side), 'in')
        }
      } else if (S.phase === 'in' || S.phase === 'out') {
        const step = SPEED * dt
        if (Math.abs(S.to - S.x) <= step) {
          S.x = S.to
          if (S.phase === 'in') { cat.current?.pose?.('stand'); S.phase = 'stay'; S.sit = t + rnd(800, 1800); S.doze = t + rnd(15000, 35000); S.shift = t + rnd(50000, 100000) }
          else { cat.current?.pose?.('loaf'); S.phase = 'away'; S.until = t + rnd(60000, 180000) }
        } else S.x += Math.sign(S.to - S.x) * step
      } else if (S.phase === 'stay') {
        if (S.sit && t > S.sit) { S.sit = 0; cat.current?.pose?.('loaf') }
        if (!S.asleep && !S.sit && t > S.doze) sleep(true)
        const leave = t > S.ends || !live.current, move = t > S.shift && S.ends - t > 25000
        if (leave || move) {
          S.then = leave ? 'out' : 'in'
          S.phase = 'waking'
          if (S.asleep) { sleep(false); S.until = t + rnd(1500, 2800) } // il se réveille avant de bouger
          else S.until = t
        }
      } else if (S.phase === 'waking' && t > S.until) {
        walkTo(S.then === 'out' ? outside(S.side) : spot(S.side), S.then) // repart par où il est venu, ou change de place du même côté
      }
      put()
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [w, calm])

  return (
    <div ref={box} className="scene-cat" style={{ width: w, height: H }} onClick={() => cat.current?.poke()}>
      <div ref={face} className="free-face"><Trinket id="obj-chat" h={H} variant={variant} copy={copy} ref={cat} /></div>
    </div>
  )
}
