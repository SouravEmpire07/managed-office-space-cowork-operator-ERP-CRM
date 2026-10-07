'use client'

import { useRef } from 'react'
import Mark from './Mark'
import { gsap, ScrollTrigger, SplitText, useScene, scrollToId } from './motion'
import { DEMO_URL } from './links'

// The mark's plot square is a square rotated -38.8°; its bounding box is
// side × (cos 38.8° + sin 38.8°) wide.
const PLOT_ANGLE = -38.8
const BBOX_PER_SIDE = Math.cos((38.8 * Math.PI) / 180) + Math.sin((38.8 * Math.PI) / 180)

export default function Hero() {
  const root = useRef<HTMLElement>(null)

  useScene(root, ({ wide }) => {
    const q = gsap.utils.selector(root)
    // Lift the pre-boot hide first, so every tween below records real start values.
    document.documentElement.classList.add('mk-ready')
    const title = q('.hx-title')[0] as HTMLElement
    const split = SplitText.create(title, { type: 'lines', mask: 'lines', linesClass: 'hx-line' })
    const back = q('.hx-layer--back')[0] as HTMLElement
    const front = q('.hx-layer--front')[0] as HTMLElement

    // ── entrance (time-based, once) ──
    const intro = gsap.timeline({ defaults: { ease: 'settle' } })
    intro
      .from(back, { x: -140, y: 160, opacity: 0, duration: 1.1 }, 0)
      .from(front, { rotate: -24, scale: 0.72, opacity: 0, duration: 1.2 }, 0.08)
      .from(q('.mk-mark__plot'), { scale: 0, transformOrigin: '50% 50%', duration: 0.7, ease: 'back.out(3)' }, 0.75)
      .from(split.lines, { yPercent: 105, duration: 1.1, stagger: 0.09 }, 0.2)
      .from(q('.hx-sub, .hx-cta > *, .hx-foot'), { y: 24, opacity: 0, duration: 0.9, stagger: 0.08 }, 0.75)

    // ── the mark leans toward the pointer (own wrappers, so scroll never fights it) ──
    const tilt = q('.hx-tilt')[0] as HTMLElement
    const par = q('.hx-par')[0] as HTMLElement
    const rx = gsap.quickTo(tilt, 'rotationX', { duration: 0.9, ease: 'power3' })
    const ry = gsap.quickTo(tilt, 'rotationY', { duration: 0.9, ease: 'power3' })
    const px = gsap.quickTo(par, 'x', { duration: 1.2, ease: 'power3' })
    const py = gsap.quickTo(par, 'y', { duration: 1.2, ease: 'power3' })
    let scrolled = false
    const level = () => { rx(0); ry(0); px(0); py(0) }
    const onMove = (e: PointerEvent) => {
      if (scrolled) return
      const nx = e.clientX / window.innerWidth - 0.5
      const ny = e.clientY / window.innerHeight - 0.5
      ry(nx * 18); rx(-ny * 14); px(-nx * 40); py(-ny * 40)
    }
    window.addEventListener('pointermove', onMove)

    // ── scroll: the shadow tile drifts off, then the plot swallows the screen ──
    const hole = q('.hx-layer--front .mk-mark__hole')[0] as unknown as SVGGraphicsElement
    const plot = q('.hx-plot')[0] as HTMLElement
    const plunge = gsap.parseEase('power2.in')
    const pin = q('.hx-pin')[0] as HTMLElement
    const art = q('.hx-art')[0] as HTMLElement
    // The overlay is re-anchored to the real plot square on every frame, so the
    // hand-off is exact wherever the mark has drifted or tilted to.
    const sync = (self: ScrollTrigger) => {
      const now = self.progress > 0.002
      if (now !== scrolled) { scrolled = now; if (now) level() }
      const covered = self.progress > 0.96
      pin.style.backgroundColor = covered ? '#060b0a' : ''
      art.style.visibility = covered ? 'hidden' : ''
      const from = wide ? 0.38 : 0.08
      const local = gsap.utils.clamp(0, 1, (self.progress - from) / (1 - from))
      if (local <= 0 || !self.isActive) { plot.style.visibility = 'hidden'; return }
      const r = hole.getBoundingClientRect()
      const side = r.width / BBOX_PER_SIDE
      const cover = (Math.hypot(window.innerWidth, window.innerHeight) * 1.15) / side
      gsap.set(plot, {
        visibility: 'visible', width: side, height: side, rotate: PLOT_ANGLE,
        left: r.left + r.width / 2 - side / 2, top: r.top + r.height / 2 - side / 2,
        scale: 1 + plunge(local) * (cover - 1),
      })
    }

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: pin, start: 'top top', end: wide ? '+=140%' : '+=80%', scrub: wide ? 1 : true, pin: true,
        invalidateOnRefresh: true, onUpdate: sync, onRefresh: sync, onLeave: sync, onEnterBack: sync, onLeaveBack: sync,
      },
    })
    tl.fromTo(q('.hx-copy'), { y: 0, autoAlpha: 1 }, { y: -120, autoAlpha: 0, duration: 0.4, ease: 'power2.in' }, 0)
      .fromTo(back, { x: 0, y: 0, rotate: 0 }, { x: -90, y: 110, rotate: -8, duration: 0.6 }, 0)
      .fromTo(q('.hx-art'), { scale: 1 }, { scale: 1.06, duration: 0.5, ease: 'power1.inOut' }, 0)
      .to({}, { duration: 1 }, 0)

    return () => {
      window.removeEventListener('pointermove', onMove)
      plot.style.visibility = 'hidden'
      pin.style.backgroundColor = ''
      art.style.visibility = ''
      split.revert()
    }
  })

  return (
    <header className="hx" ref={root}>
      <div className="hx-pin">
        <div className="hx-copy">
          <h1 className="hx-title">Your layout PDF is losing you buyers.</h1>
          <p className="hx-sub">
            BookSFT turns it into a live site plan. Every plot, every price, every sale, on one link your
            buyers can open at 11 pm.
          </p>
          <div className="hx-cta">
            <a className="mk-btn mk-btn--solid" href="#contact" onClick={(e) => { e.preventDefault(); scrollToId('contact') }}>
              Get my layout live
            </a>
            <a className="mk-btn mk-btn--line" href={DEMO_URL}>Open a live project</a>
          </div>
          <p className="hx-foot">Set up for you in a day. You send the PDF, we do the rest.</p>
        </div>
        <div className="hx-art">
          <div className="hx-tilt">
            <div className="hx-mark">
              <div className="hx-layer hx-layer--back"><div className="hx-par"><Mark part="back" /></div></div>
              <div className="hx-layer hx-layer--front"><Mark part="front" /></div>
            </div>
          </div>
        </div>
        <div className="hx-plot" aria-hidden="true" />
      </div>
    </header>
  )
}
