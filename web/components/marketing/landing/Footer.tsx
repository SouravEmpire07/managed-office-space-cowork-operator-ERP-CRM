'use client'

import { useRef } from 'react'
import Mark from './Mark'
import { gsap, useScene } from './motion'
import { CONTACT_EMAIL, DEMO_URL } from './links'

export default function Footer() {
  const root = useRef<HTMLElement>(null)

  useScene(root, () => {
    const q = gsap.utils.selector(root)
    gsap.from(q('.ft-word span'), {
      yPercent: 100, stagger: 0.04, ease: 'power3.out',
      scrollTrigger: { trigger: q('.ft-word')[0], start: 'top bottom', end: 'bottom bottom', scrub: 0.8 },
    })
    gsap.from(q('.ft-mark'), { rotate: -50, scale: 0.6, scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom bottom', scrub: 0.8 } })
  })

  return (
    <footer className="ft" ref={root}>
      <div className="ft-top">
        <nav className="ft-links" aria-label="Footer">
          <a href={DEMO_URL}>Live demo</a>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </nav>
        <p className="ft-by">
          A product of
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/xploresft-logo-white.png" alt="XploreSFT" height={16} />
        </p>
      </div>
      <div className="ft-word" aria-label="BookSFT">
        <Mark className="ft-mark" />
        <p aria-hidden="true">
          {'Book'.split('').map((c, i) => <span key={`b${i}`}>{c}</span>)}
          {'SFT'.split('').map((c, i) => <span key={`s${i}`} className="ft-sft">{c}</span>)}
        </p>
      </div>
      <p className="ft-legal">© {new Date().getFullYear()} XploreSFT. All rights reserved.</p>
    </footer>
  )
}
