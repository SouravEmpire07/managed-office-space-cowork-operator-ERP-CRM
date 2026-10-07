'use client'

import { useRef } from 'react'
import { gsap, ScrollTrigger, useScene } from './motion'

const NAMES = ['yourname', 'cedarline', 'yournextlaunch']

export default function YourBrand() {
  const root = useRef<HTMLElement>(null)

  useScene(root, () => {
    const q = gsap.utils.selector(root)
    const slot = q('.yb-name')[0] as HTMLElement

    // Type, hold, erase, next — a sales manager imagining their own address.
    const typing = gsap.timeline({ repeat: -1, paused: true })
    NAMES.forEach((name) => {
      const o = { n: 0 }
      typing
        .to(o, { n: name.length, duration: name.length * 0.08, ease: 'none', onUpdate: () => { slot.textContent = name.slice(0, Math.round(o.n)) } })
        .to({}, { duration: 1.6 })
        .to(o, { n: 0, duration: name.length * 0.035, ease: 'none', onUpdate: () => { slot.textContent = name.slice(0, Math.round(o.n)) } })
    })
    slot.textContent = ''
    ScrollTrigger.create({ trigger: root.current, start: 'top 75%', end: 'bottom top', onToggle: (s) => (s.isActive ? typing.play() : typing.pause()) })

    gsap.from(q('.yb-browser'), {
      y: 160, rotationX: 28, transformPerspective: 1400, transformOrigin: '50% 100%', autoAlpha: 0, ease: 'power3.out',
      scrollTrigger: { trigger: root.current, start: 'top 85%', end: 'top 25%', scrub: 0.8 },
    })
    gsap.from(q('.yb-copy > *'), { y: 40, autoAlpha: 0, stagger: 0.08, scrollTrigger: { trigger: q('.yb-copy')[0], start: 'top 85%', end: 'top 55%', scrub: true } })
    gsap.to(q('.yb-shot img'), { yPercent: -8, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom top', scrub: true } })
    return () => typing.kill()
  })

  return (
    <section className="yb" ref={root} aria-labelledby="yb-title">
      <div className="yb-browser">
        <div className="yb-bar">
          <i /><i /><i />
          <p className="yb-url">
            <span className="yb-lock" aria-hidden="true" />
            <span className="yb-name">yourname</span><span className="yb-caret" aria-hidden="true" />.xploresft.com
          </p>
        </div>
        <div className="yb-shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marketing/screens/carousel.webp" alt="A developer's own BookSFT site: project carousel with aerial photography" width={1440} height={900} loading="lazy" decoding="async" />
        </div>
      </div>
      <div className="yb-copy">
        <h2 id="yb-title">Your name on the door.</h2>
        <p>Your logo, your projects, your own web address. Your buyers see your company, not ours.</p>
      </div>
    </section>
  )
}
