'use client'

import { useMemo, useRef } from 'react'
import { gsap, SplitText, useScene, hold, HOLD_PCT } from './motion'
import { PLOTS, PLAN_W, PLAN_H } from './cedar-data'
import { DEMO_PLAN_URL } from './links'

const COLOR = { a: '#22c55e', b: '#ef4444', s: '#7f1d1d', x: '#9ca3af', n: '#f59e0b' } as const
const GATE = { x: 1811, y: 1870 }
const HERO_PLOT = '121'
const COUNTS = [
  { k: 'a', label: 'available', n: 147 },
  { k: 'b', label: 'booked', n: 31 },
  { k: 's', label: 'sold', n: 52 },
  { k: 'n', label: 'in negotiation', n: 12 },
  { k: 'x', label: 'blocked', n: 11 },
] as const

function centroid(poly: number[]) {
  let x = 0, y = 0
  for (let i = 0; i < poly.length; i += 2) { x += poly[i]; y += poly[i + 1] }
  const n = poly.length / 2
  return { x: x / n, y: y / n }
}

// Seeded wobble so the pen strokes look hand-drawn but render identically everywhere.
function rand(seed: number) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}
function scribbleCircle(cx: number, cy: number, rx: number, ry: number, seed: number) {
  const r = rand(seed)
  const pts: string[] = []
  const turns = 1.18
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2 * turns - 0.6
    const k = 1 + (r() - 0.5) * 0.12 + i * 0.002
    pts.push(`${(cx + Math.cos(t) * rx * k).toFixed(1)},${(cy + Math.sin(t) * ry * k).toFixed(1)}`)
  }
  return 'M' + pts.join(' L')
}
function scribbleCross(cx: number, cy: number, s: number) {
  return `M${cx - s},${cy - s * 0.8} Q${cx},${cy + s * 0.1} ${cx + s * 1.05},${cy + s * 0.85} M${cx + s * 0.9},${cy - s * 0.9} Q${cx + s * 0.1},${cy - s * 0.05} ${cx - s * 0.95},${cy + s * 0.9}`
}

export default function PdfToLive() {
  const root = useRef<HTMLElement>(null)

  const { plots, notes, hero } = useMemo(() => {
    const plots = PLOTS.map(([id, s, poly]) => {
      const c = centroid(poly)
      return { id, s, d: 'M' + poly.join(' ').replace(/(\d+) (\d+)/g, '$1,$2'), c, dist: Math.hypot(c.x - GATE.x, c.y - GATE.y) }
    })
    const at = (id: string) => plots.find((p) => p.id === id)!.c
    const p23 = at('23'), p34 = at('34'), p140 = at('140'), p203 = at('203'), p88 = at('88')
    const notes = [
      { path: scribbleCircle(p23.x, p23.y, 120, 95, 7), text: 'sold??', tx: p23.x - 40, ty: p23.y - 150 },
      { path: scribbleCross(p34.x, p34.y, 52), text: 'old price!', tx: p34.x + 40, ty: p34.y + 170 },
      { path: scribbleCircle(p140.x, p140.y, 115, 70, 11) + ` M${p140.x - 120},${p140.y + 20} C${p140.x - 260},${p140.y + 40} ${p140.x - 300},${p140.y + 140} ${p140.x - 330},${p140.y + 210}`, text: 'ask Suresh', tx: p140.x - 470, ty: p140.y + 300 },
      { path: `M${p203.x - 140},${p203.y + 10} L${p203.x + 140},${p203.y - 6}`, text: '₹3,950 → 4,150?', tx: p203.x - 150, ty: p203.y - 70 },
      { path: scribbleCircle(p88.x, p88.y, 90, 80, 23), text: 'on hold for broker', tx: p88.x - 160, ty: p88.y + 165 },
    ]
    return { plots, notes, hero: at(HERO_PLOT) }
  }, [])

  useScene(root, ({ wide }) => {
    const q = gsap.utils.selector(root)
    root.current!.classList.add('is-live')
    const live = q('.pl-live-title')[0] as HTMLElement
    const split = SplitText.create(live, { type: 'lines', mask: 'lines' })
    const polys = (q('.pl-plot') as unknown as SVGPathElement[]).slice().sort((a, b) => Number(a.dataset.dist) - Number(b.dataset.dist))
    const strokes = q('.pl-note path')
    const words = q('.pl-note text')
    const counts = q('.pl-count b') as HTMLElement[]

    gsap.set(polys, { fillOpacity: 0, strokeOpacity: 0 })
    gsap.set(strokes, { drawSVG: '0%' })
    gsap.set(words, { clipPath: 'inset(0 100% 0 0)' })
    gsap.set(q('.pl-sheet'), { rotate: -2.2, filter: 'grayscale(1) contrast(1.35) brightness(1.06) sepia(0.12)' })
    // desktop: card pops in beside the plan; phone: bottom sheet slides up
    gsap.set(q('.pl-popup'), wide ? { autoAlpha: 0, x: 40, scale: 0.94 } : { autoAlpha: 1, yPercent: 110 })
    gsap.set(q('.pl-cursor'), { autoAlpha: 0 })


    // timeline marks (fraction of the scene); phones overlap the hand-offs so
    // there is never an empty frame between one caption and the next
    const M = wide
      ? { liveIn: 0.38, subIn: 0.44, cursor: 0.78, tap: 0.85, sheetIn: 0.87, rows: 0.9 }
      : { liveIn: 0.3, subIn: 0.33, cursor: 0.7, tap: 0.76, sheetIn: 0.78, rows: 0.81 }
    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: root.current, start: 'top top', end: `+=${(wide ? 520 : 420) + HOLD_PCT}%`, scrub: 0.7, pin: true, invalidateOnRefresh: true },
    })
    // PDF phase — the sales manager's pen. On phones the PDF arrives while the
    // section scrolls in, so there is never a blank screen before the pin.
    if (wide) {
      tl.from(q('.pl-pdf-copy > *'), { y: 30, autoAlpha: 0, stagger: 0.03, duration: 0.06 }, 0)
        .from(q('.pl-sheet'), { y: 80, autoAlpha: 0, duration: 0.08, ease: 'power2.out' }, 0)
    } else {
      gsap.timeline({ scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'top 30%', scrub: true } })
        .from(q('.pl-pdf-copy > *'), { y: 30, autoAlpha: 0, stagger: 0.1, duration: 0.5 }, 0)
        .from(q('.pl-sheet'), { y: 80, autoAlpha: 0, duration: 0.6, ease: 'power2.out' }, 0.2)
    }
    strokes.forEach((s, i) => {
      tl.to(s, { drawSVG: '100%', duration: 0.05, ease: 'power1.inOut' }, 0.08 + i * 0.035)
      tl.to(words[i], { clipPath: 'inset(0 0% 0 0)', duration: 0.04 }, 0.11 + i * 0.035)
    })
    // The turn — ink lifts, colour arrives
    tl.to(q('.pl-pdf-copy'), { autoAlpha: 0, x: -40, duration: 0.05 }, 0.3)
      .to(q('.pl-tab'), { autoAlpha: 0, y: -12, duration: 0.03 }, 0.3)
      .to(strokes, { drawSVG: '100% 100%', duration: 0.05, stagger: 0.006 }, 0.31)
      .to(words, { autoAlpha: 0, duration: 0.03 }, 0.31)
      .to(q('.pl-sheet'), { rotate: 0, filter: 'grayscale(0) contrast(1) brightness(1) sepia(0)', duration: 0.08, ease: 'power2.inOut' }, 0.33)
      .from(split.lines, { yPercent: 110, stagger: 0.015, duration: 0.06, ease: 'power3.out' }, M.liveIn)
      .from(q('.pl-live-sub'), { autoAlpha: 0, y: 16, duration: 0.05 }, M.subIn)
    // Every plot lights up, gate first
    tl.to(polys, { fillOpacity: 0.46, strokeOpacity: 0.95, duration: 0.05, stagger: { each: 0.0006 } }, 0.46)
      .from(q('.pl-counts'), { autoAlpha: 0, y: 20, duration: 0.05 }, 0.5)
    COUNTS.forEach((c, i) => {
      const o = { v: 0 }
      tl.to(o, { v: c.n, duration: 0.12, onUpdate: () => { counts[i].textContent = String(Math.round(o.v)) } }, 0.48)
    })
    // Lift it into the third dimension
    if (wide) {
      tl.to(q('.pl-sheet'), { rotationX: 42, rotationZ: -11, y: '4vh', duration: 0.14, ease: 'power2.inOut' }, 0.64)
        // pan so the tapped plot clears the popup that opens on the right
        .to(q('.pl-sheet'), { x: '-15vw', duration: 0.1, ease: 'power2.inOut' }, 0.76)
    } else {
      // phone: clear the top for the bottom sheet — copy steps aside, plan rises
      tl.to(q('.pl-live-copy'), { autoAlpha: 0, y: -20, duration: 0.05 }, M.sheetIn)
        .to(q('.pl-sheet'), { y: '-24vh', duration: 0.08, ease: 'power2.inOut' }, M.sheetIn)
    }
    // A buyer taps plot 121
    tl.set(q('.pl-cursor'), { autoAlpha: 1 }, M.cursor)
      .fromTo(q('.pl-cursor'), { x: hero.x + 700, y: hero.y + 520 }, { x: hero.x, y: hero.y, duration: 0.07, ease: 'power2.out' }, M.cursor)
      .to(q('.pl-hero-plot'), { strokeOpacity: 1, fillOpacity: 0.85, duration: 0.02 }, M.tap)
      .fromTo(q('.pl-ripple'), { attr: { r: 10 }, opacity: 0.9 }, { attr: { r: 240 }, opacity: 0, duration: 0.06 }, M.tap)
      .to(q('.pl-popup'), wide ? { autoAlpha: 1, x: 0, scale: 1, duration: 0.06, ease: 'back.out(1.6)' } : { yPercent: 0, duration: 0.07, ease: 'power3.out' }, M.sheetIn)
      .from(q('.pl-popup-row'), { autoAlpha: 0, x: 16, stagger: 0.008, duration: 0.03 }, M.rows)

    hold(tl, wide ? 520 : 420)
    return () => { split.revert(); root.current?.classList.remove('is-live') }
  })

  return (
    <section className="pl" ref={root} aria-labelledby="pl-live-title">
      <div className="pl-pdf-copy">
        <h2 className="pl-pdf-title">The PDF was out of date the day you sent it.</h2>
        <p>Sold plots still look free.</p>
        <p>Last month’s prices are still going around.</p>
        <p>Your brokers are selling from Rev 4.</p>
      </div>

      <div className="pl-live-copy">
        <h2 className="pl-live-title" id="pl-live-title"><span>Meet your layout.</span> <span>Live.</span></h2>
        <p className="pl-live-sub">
          Every plot in colour, updated the second it sells. This is Cedar Meadows, a real BookSFT site.{' '}
          <a href={DEMO_PLAN_URL}>Open it yourself</a>.
        </p>
      </div>

      <div className="pl-stage">
        <div className="pl-sheet">
          <span className="pl-tab" aria-hidden="true">LAYOUT_Rev7_FINAL(2).pdf</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marketing/cedar-plan.webp" alt="Cedar Meadows master layout: 253 plots around a central park and clubhouse" width={2880} height={1760} loading="lazy" decoding="async" />
          <svg viewBox={`0 0 ${PLAN_W} ${PLAN_H}`} className="pl-svg" aria-hidden="true">
            {plots.map((p) => (
              <path
                key={p.id}
                d={p.d + 'Z'}
                data-dist={p.dist.toFixed(0)}
                className={`pl-plot${p.id === HERO_PLOT ? ' pl-hero-plot' : ''}`}
                fill={COLOR[p.s]}
                stroke={COLOR[p.s]}
              />
            ))}
            <g className="pl-notes">
              {notes.map((n, i) => (
                <g key={i} className="pl-note">
                  <path d={n.path} />
                  <text x={n.tx} y={n.ty}>{n.text}</text>
                </g>
              ))}
            </g>
            <circle className="pl-ripple" cx={hero.x} cy={hero.y} r={0} />
            <g className="pl-cursor">
              <path d="M0,0 L0,150 L38,112 L66,176 L92,164 L64,100 L118,100 Z" />
            </g>
          </svg>
        </div>

        <aside className="pl-popup" aria-label="Plot 121 as a buyer sees it">
          <p className="pl-popup-project">Cedar Meadows</p>
          <p className="pl-popup-title">Plot 121</p>
          <p className="pl-popup-status"><i /> Available</p>
          <dl className="pl-popup-specs">
            <div><dt>Size</dt><dd>30 × 65 ft</dd></div>
            <div><dt>Area</dt><dd>1,950 sq ft</dd></div>
            <div><dt>Facing</dt><dd>West</dd></div>
            <div><dt>Corner</dt><dd>Yes</dd></div>
          </dl>
          <div className="pl-popup-rows">
            <p className="pl-popup-row"><span>Base, ₹4,450 a sq ft</span><span>₹86,77,500</span></p>
            <p className="pl-popup-row"><span>Corner premium</span><span>₹4,87,500</span></p>
            <p className="pl-popup-row"><span>Development charges</span><span>₹2,92,500</span></p>
            <p className="pl-popup-row"><span>Clubhouse membership</span><span>₹2,50,000</span></p>
            <p className="pl-popup-row"><span>Stamp duty and registration</span><span>₹6,04,915</span></p>
            <p className="pl-popup-row"><span>Corpus fund and legal</span><span>₹1,22,500</span></p>
            <p className="pl-popup-row pl-popup-total"><span>All-in</span><span>₹1,04,34,915</span></p>
          </div>
          <p className="pl-popup-cta">Book this plot</p>
        </aside>

        <p className="pl-counts" aria-label="Live plot counts">
          {COUNTS.map((c) => (
            <span key={c.k} className="pl-count"><i style={{ background: COLOR[c.k] }} /><b>{c.n}</b> {c.label}</span>
          ))}
        </p>
      </div>
    </section>
  )
}
