'use client'

import { useMemo, useRef } from 'react'
import { gsap, useScene, hold, HOLD_PCT } from './motion'
import { PLOTS } from './cedar-data'

const COLOR = { a: '#22c55e', b: '#ef4444', s: '#7f1d1d', x: '#9ca3af', n: '#f59e0b' } as const
const PLOT = '42'
const STATES = ['Available', 'Negotiation', 'Booked', 'Sold'] as const

function useCrop() {
  return useMemo(() => {
    const row = PLOTS.find((p) => p[0] === PLOT)!
    const xs = row[2].filter((_, i) => i % 2 === 0), ys = row[2].filter((_, i) => i % 2 === 1)
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2
    const w = 760, h = 470
    const box = { x: cx - w / 2, y: cy - h / 2, w, h }
    const near = PLOTS.filter(([, , poly]) => poly.some((v, i) => (i % 2 === 0 ? v > box.x - 100 && v < box.x + w + 100 : v > box.y - 100 && v < box.y + h + 100)))
      .map(([id, s, poly]) => ({ id, s, d: 'M' + poly.join(' ').replace(/(\d+) (\d+)/g, '$1,$2') + 'Z' }))
    return { box, near }
  }, [])
}

function MiniPlan({ label, className }: { label: string; className: string }) {
  const { box, near } = useCrop()
  return (
    <figure className={`ls-screen ${className}`}>
      <div className="ls-screen-body">
        <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <image href="/marketing/cedar-plan.webp" x={0} y={0} width={3600} height={2200} />
          {near.map((p) => (
            <path key={p.id} d={p.d} className={p.id === PLOT ? 'ls-target' : undefined}
              fill={p.id === PLOT ? COLOR.b : COLOR[p.s]} stroke={p.id === PLOT ? COLOR.b : COLOR[p.s]} fillOpacity={0.45} strokeWidth={4} />
          ))}
        </svg>
        <p className="ls-toast"><i />Plot 42 was just booked</p>
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  )
}

export default function LiveSync() {
  const root = useRef<HTMLElement>(null)

  useScene(root, ({ wide }) => {
    const q = gsap.utils.selector(root)
    const clock = q('.ls-clock-time')[0] as HTMLElement
    const pills = q('.ls-pill') as HTMLElement[]
    const thumb = q('.ls-thumb')[0] as HTMLElement
    const at = (i: number) => ({ x: pills[i].offsetLeft, y: pills[i].offsetTop, width: pills[i].offsetWidth, height: pills[i].offsetHeight })

    gsap.set(q('.ls-target'), { fill: COLOR.a, stroke: COLOR.a })
    gsap.set(thumb, at(0))
    gsap.set(q('.ls-toast'), { autoAlpha: 0, y: 14 })
    gsap.set(q('.ls-finger'), { autoAlpha: 0 })
    gsap.set(q('.ls-saved'), { autoAlpha: 0 })
    const seg = q('.ls-seg')[0] as HTMLElement
    pills.forEach((p, i) => p.classList.toggle('is-on', i === 0))
    seg.classList.remove('is-booked')

    // The scene assembles while it scrolls in, so the pin opens on a finished
    // frame and the clock starts almost at once — no empty or dead stretch.
    const intro = gsap.timeline({ scrollTrigger: { trigger: root.current, start: wide ? 'top 75%' : 'top bottom', end: wide ? 'top 5%' : 'top 30%', scrub: true } })
    if (wide) {
      intro.from(q('.ls-head > :not(.ls-after)'), { y: 50, autoAlpha: 0, stagger: 0.1, duration: 0.5, ease: 'power3.out' }, 0)
        .from(q('.ls-phone'), { y: 120, rotate: -6, autoAlpha: 0, duration: 0.6, ease: 'power3.out' }, 0.15)
        .from(q('.ls-screen'), { y: 80, autoAlpha: 0, stagger: 0.1, duration: 0.5, ease: 'power3.out' }, 0.25)
    } else {
      intro.from(q('.ls-head > :not(.ls-after)'), { y: 40, autoAlpha: 0, stagger: 0.1, duration: 0.5 }, 0)
        .from(q('.ls-phone'), { y: 80, autoAlpha: 0, duration: 0.6, ease: 'power3.out' }, 0.15)
        .from(q('.ls-screen'), { y: 60, autoAlpha: 0, stagger: 0.1, duration: 0.5, ease: 'power3.out' }, 0.25)
    }

    // Beat positions keep their original spacing, minus the old pinned intro;
    // the scroll length shrinks by the same share so the pace is unchanged.
    const o = 0.16
    const scene = wide ? 185 : 145
    const sec = { t: 0 }
    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: root.current, start: 'top top', end: `+=${scene + HOLD_PCT}%`, scrub: 0.6, pin: true, invalidateOnRefresh: true },
    })
    tl.to(sec, { t: 2, duration: 0.5, onUpdate: () => { clock.textContent = `4:01:${String(58 + Math.floor(sec.t)).padStart(2, '0')}`.replace('4:01:60', '4:02:00') } }, 0.2 - o)
      .set(q('.ls-finger'), { autoAlpha: 1 }, 0.36 - o)
      .fromTo(q('.ls-finger'), { x: 40, y: 140 }, { x: () => pills[2].offsetLeft + pills[2].offsetWidth / 2, y: () => pills[2].offsetTop + pills[2].offsetHeight / 2, duration: 0.14, ease: 'power2.inOut' }, 0.36 - o)
      .to(q('.ls-finger'), { scale: 0.82, duration: 0.03, yoyo: true, repeat: 1 }, 0.52 - o)
      .to(thumb, { ...at(2), duration: 0.05, ease: 'snap' }, 0.55 - o)
      .call(() => { pills.forEach((p, i) => p.classList.toggle('is-on', i === 2)); seg.classList.add('is-booked') }, [], 0.56 - o)
      .call(() => { pills.forEach((p, i) => p.classList.toggle('is-on', i === 0)); seg.classList.remove('is-booked') }, [], 0.549 - o)
      .to(q('.ls-saved'), { autoAlpha: 1, duration: 0.03 }, 0.58 - o)
      .to(clock, { color: '#ef4444', duration: 0.02 }, 0.6 - o)
      .call(() => { clock.textContent = '4:02:00' }, [], 0.6 - o)
      .to(q('.ls-target'), { fill: COLOR.b, stroke: COLOR.b, duration: 0.03, stagger: 0.012 }, 0.6 - o)
      .fromTo(q('.ls-screen-body'), { boxShadow: '0 0 0 0 rgba(239,68,68,0)' }, { boxShadow: '0 0 0 6px rgba(239,68,68,.35)', duration: 0.03, yoyo: true, repeat: 1, stagger: 0.012 }, 0.6 - o)
      .to(q('.ls-toast'), { autoAlpha: 1, y: 0, duration: 0.05, stagger: 0.012, ease: 'back.out(2)' }, 0.62 - o)
      .from(q('.ls-after'), { autoAlpha: 0, y: 30, duration: 0.1 }, 0.74 - o)
    hold(tl, scene)
  })

  return (
    <section className="ls" ref={root} aria-labelledby="ls-title">
      <div className="ls-head">
        <p className="ls-clock" aria-hidden="true"><span className="ls-clock-time">4:02:00</span><small>pm</small></p>
        <h2 id="ls-title">Sold at 4:02. Shows sold at 4:02.</h2>
        <p className="ls-lede">Remember 42? Your sales rep taps once. Every screen showing your layout changes with it.</p>
        <p className="ls-after">No double bookings. No “sorry sir, that one went yesterday.”</p>
      </div>

      <div className="ls-stage">
        <div className="ls-phone-wrap">
        <div className="ls-phone" aria-hidden="true">
          <div className="ls-phone-notch" />
          <p className="ls-app-top">Cedar Meadows</p>
          <div className="ls-card">
            <p className="ls-card-title">Plot 42</p>
            <p className="ls-card-meta">40 × 55 ft, south facing, Phase 1</p>
            <div className="ls-seg is-booked">
              <span className="ls-thumb" />
              {STATES.map((s, i) => (
                <span key={s} className={`ls-pill${i === 2 ? ' is-on' : ''}`}>{s}</span>
              ))}
              <span className="ls-finger" />
            </div>
            <p className="ls-saved">Saved. Live everywhere.</p>
          </div>
          <div className="ls-list">
            <p><span>Plot 41</span><em className="st-a">Available</em></p>
            <p><span>Plot 43</span><em className="st-a">Available</em></p>
            <p><span>Plot 45</span><em className="st-s">Sold</em></p>
            <p><span>Plot 48</span><em className="st-b">Booked</em></p>
          </div>
        </div>
        </div>

        <div className="ls-screens">
          <MiniPlan label="Buyer browsing at home" className="ls-screen--laptop" />
          <MiniPlan label="Buyer on the go" className="ls-screen--phone" />
          <MiniPlan label="Broker’s shared link" className="ls-screen--link" />
        </div>
      </div>
    </section>
  )
}
