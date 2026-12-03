/* Recadrer une image avant l'envoi : on la fait glisser dans le cadre, on zoome (curseur, molette, pincement à deux doigts).
   Le résultat est dessiné dans un canvas à la taille demandée, puis compressé comme les autres images (WebP, JPEG en secours). */
import { useEffect, useRef, useState } from 'react'
import { DlgHead, Err, Modal } from '../lib/ui'

const VIEW = 280 // côté du cadre à l'écran, en px

export default function ImageCropper({ source, outW, outH, round = false, title, onDone, onCancel }: {
  source: Blob
  outW: number
  outH: number
  round?: boolean
  title: string
  onDone: (b: Blob) => Promise<void> | void
  onCancel: () => void
}) {
  const [img, setImg] = useState<ImageBitmap | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 }) // décalage du centre de l'image par rapport au centre du cadre, en px écran
  const vw = VIEW, vh = Math.round(VIEW * (outH / outW))
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; z: number } | null>(null)

  useEffect(() => {
    let live = true, bmp: ImageBitmap | null = null
    createImageBitmap(source, { imageOrientation: 'from-image' })
      .then((b) => { if (live) { bmp = b; setImg(b) } else b.close() })
      .catch(() => setError('Impossible de lire cette image. Essaie une photo en JPEG ou en PNG.'))
    return () => { live = false; bmp?.close() }
  }, [source])

  // À zoom 1, l'image couvre juste le cadre ; on ne la laisse jamais découvrir un bord.
  const base = img ? Math.max(vw / img.width, vh / img.height) : 1
  const scale = base * zoom
  const dw = img ? img.width * scale : vw, dh = img ? img.height * scale : vh
  const clampPos = (p: { x: number; y: number }, w = dw, h = dh) => ({
    x: Math.max(-(w - vw) / 2, Math.min((w - vw) / 2, p.x)),
    y: Math.max(-(h - vh) / 2, Math.min((h - vh) / 2, p.y)),
  })
  const setZoomKeep = (z: number) => {
    const nz = Math.max(1, Math.min(4, z))
    const k = nz / zoom
    setZoom(nz)
    setPos((p) => clampPos({ x: p.x * k, y: p.y * k }, (img?.width ?? 0) * base * nz, (img?.height ?? 0) * base * nz))
  }

  const down = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom }
    }
  }
  const move = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()]
      setZoomKeep(pinch.current.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d))
      return
    }
    setPos((p) => clampPos({ x: p.x + e.clientX - prev.x, y: p.y + e.clientY - prev.y }))
  }
  const up = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
  }
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 30 : 8
    const d: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
    if (d[e.key]) { e.preventDefault(); setPos((p) => clampPos({ x: p.x + d[e.key][0], y: p.y + d[e.key][1] })) }
    if (e.key === '+' || e.key === '=') setZoomKeep(zoom * 1.1)
    if (e.key === '-') setZoomKeep(zoom / 1.1)
  }

  // La molette zoome (l'écouteur doit être non passif pour empêcher la page de défiler).
  const frame = useRef<HTMLDivElement>(null)
  const zoomRef = useRef(setZoomKeep)
  zoomRef.current = setZoomKeep
  const zRef = useRef(zoom)
  zRef.current = zoom
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const f = (e: WheelEvent) => { e.preventDefault(); zoomRef.current(zRef.current * (e.deltaY < 0 ? 1.08 : 1 / 1.08)) }
    el.addEventListener('wheel', f, { passive: false })
    return () => el.removeEventListener('wheel', f)
  }, [img])

  async function confirm() {
    if (!img) return
    setBusy(true); setError('')
    try {
      // Partie de l'image visible dans le cadre, en pixels de l'image.
      const sw = vw / scale, sh = vh / scale
      const sx = img.width / 2 - pos.x / scale - sw / 2, sy = img.height / 2 - pos.y / scale - sh / 2
      const cv = document.createElement('canvas')
      cv.width = outW; cv.height = outH
      const x = cv.getContext('2d')!
      x.imageSmoothingQuality = 'high'
      x.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH)
      let blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/webp', 0.85))
      if (!blob || blob.type !== 'image/webp') blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/jpeg', 0.88))
      if (!blob) throw new Error('La conversion de l’image a échoué.')
      await onDone(blob)
    } catch (e) { setError((e as Error).message || 'Une erreur est survenue.'); setBusy(false) }
  }

  return (
    <Modal onClose={onCancel} title={title}>
      <DlgHead title={title} sub="Fais glisser l’image pour la placer, zoome avec le curseur, la molette ou deux doigts." onClose={onCancel} />
      <div
        ref={frame}
        className={`crop-frame${round ? ' round' : ''}`}
        style={{ width: vw, height: vh }}
        tabIndex={0}
        role="application"
        aria-label="Zone de recadrage : flèches pour déplacer, plus et moins pour zoomer"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
      >
        {img && <CanvasImage img={img} w={dw} h={dh} x={vw / 2 - dw / 2 + pos.x} y={vh / 2 - dh / 2 + pos.y} />}
        {!img && !error && <p className="muted small" role="status" style={{ margin: 'auto' }}>Chargement…</p>}
      </div>
      <label className="field crop-zoom">
        <span className="row" style={{ justifyContent: 'space-between' }}>Zoom <span className="muted small num">{Math.round(zoom * 100)} %</span></span>
        <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoomKeep(Number(e.target.value))} disabled={!img} />
      </label>
      <Err>{error}</Err>
      <div className="row">
        <button className="btn primary" disabled={!img || busy} onClick={() => void confirm()}>{busy ? 'Envoi…' : 'Valider'}</button>
        <button className="btn ghost" onClick={() => { setZoomKeep(1); setPos({ x: 0, y: 0 }) }} disabled={!img || busy}>Recentrer</button>
        <button className="btn ghost" onClick={onCancel} disabled={busy}>Annuler</button>
      </div>
    </Modal>
  )
}

/** L'image dans le cadre, dessinée sur un canvas (un ImageBitmap ne se met pas dans une balise <img>). */
function CanvasImage({ img, w, h, x, y }: { img: ImageBitmap; w: number; h: number; x: number; y: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = Math.round(cv.clientWidth * dpr); cv.height = Math.round(cv.clientHeight * dpr)
    const c = cv.getContext('2d')!
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, cv.width, cv.height)
    c.imageSmoothingQuality = 'high'
    c.drawImage(img, x, y, w, h)
  }, [img, w, h, x, y])
  return <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-hidden="true" />
}
