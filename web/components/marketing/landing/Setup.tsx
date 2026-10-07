'use client'

import { useRef } from 'react'
import { gsap, useScene } from './motion'

const STEPS = [
  { when: 'Today', what: 'Send us your layout PDF and your price list.' },
  { when: 'Tonight', what: 'We map every plot, every price and every document onto your live site.' },
  { when: 'Tomorrow', what: 'Share one link. Your buyers do the rest.' },
]

export default function Setup() {
  const root = useRef<HTMLElement>(null)

  useScene(root, ({ wide }) => {
    const q = gsap.utils.selector(root)
    if (wide) {
      const tl = gsap.timeline({ scrollTrigger: { trigger: root.current, start: 'top 70%', end: 'bottom 75%', scrub: 0.6 } })
      tl.from(q('.su-title'), { autoAlpha: 0, y: 40, duration: 0.3 }, 0)
        .from(q('.su-rail-fill'), { scaleX: 0, transformOrigin: '0 50%', duration: 1, ease: 'none' }, 0.15)
        .from(q('.su-tile'), { left: '0%', rotate: -90, duration: 1, ease: 'none' }, 0.15)
      ;(q('.su-step') as HTMLElement[]).forEach((s, i) => {
        tl.from(s, { y: 60, autoAlpha: 0, duration: 0.25, ease: 'power3.out' }, 0.15 + i * 0.33)
      })
      return
    }
    // Phone: a vertical line fills downward as you scroll; each step lights up
    // the moment the line reaches its point.
    gsap.from(q('.su-title'), { autoAlpha: 0, y: 40, scrollTrigger: { trigger: root.current, start: 'top 85%', end: 'top 55%', scrub: 0.6 } })
    const track = q('.su-track')[0] as HTMLElement
    const steps = q('.su-step') as HTMLElement[]
    const tl = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: track, start: 'top 65%', end: 'bottom 55%', scrub: 0.6 } })
    tl.fromTo(q('.su-rail-fill'), { scaleY: 0 }, { scaleY: 1, transformOrigin: '50% 0', duration: 1 }, 0)
      .fromTo(q('.su-tile'), { top: '0%' }, { top: '100%', duration: 1 }, 0)
    steps.forEach((s) => {
      const at = Math.min(0.95, (s.offsetTop + 14) / track.offsetHeight)
      tl.fromTo(s, { autoAlpha: 0.22 }, { autoAlpha: 1, duration: 0.06 }, Math.max(0, at - 0.06))
        .fromTo(s.querySelector('.su-dot'), { backgroundColor: '#f6f7f6', scale: 0.7 }, { backgroundColor: '#13826b', scale: 1, duration: 0.05 }, Math.max(0, at - 0.05))
    })
  })

  return (
    <section className="su" ref={root} aria-labelledby="su-title">
      <h2 className="su-title" id="su-title">Send it today. Sell from it tomorrow.</h2>
      <div className="su-track">
        <div className="su-rail" aria-hidden="true">
          <span className="su-rail-fill" />
          <span className="su-tile" />
        </div>
        <ol className="su-steps">
          {STEPS.map((s) => (
            <li key={s.when} className="su-step">
              <span className="su-dot" aria-hidden="true" />
              <p className="su-when">{s.when}</p>
              <p className="su-what">{s.what}</p>
            </li>
          ))}
        </ol>
      </div>
      <p className="su-note">You don’t learn new software. We set it up, your team just marks plots sold.</p>
    </section>
  )
}
