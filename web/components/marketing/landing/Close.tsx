'use client'

import { useRef } from 'react'
import LeadForm from '../LeadForm'
import { gsap, SplitText, useScene } from './motion'
import { CONTACT_EMAIL, CONTACT_PHONE, DEMO_URL } from './links'

export default function Close() {
  const root = useRef<HTMLElement>(null)

  useScene(root, () => {
    const q = gsap.utils.selector(root)
    const title = q('.cl-title')[0] as HTMLElement
    const split = SplitText.create(title, { type: 'lines', mask: 'lines' })
    const tl = gsap.timeline({ scrollTrigger: { trigger: root.current, start: 'top 75%', end: 'top 15%', scrub: 0.7 } })
    tl.from(split.lines, { yPercent: 110, stagger: 0.12, duration: 0.5, ease: 'power3.out' }, 0)
      .from(q('.cl-side > *'), { y: 40, autoAlpha: 0, stagger: 0.08, duration: 0.4 }, 0.25)
      .from(q('.cl-form'), { y: 80, autoAlpha: 0, duration: 0.5, ease: 'power3.out' }, 0.3)
    return () => split.revert()
  })

  return (
    <section className="cl" id="contact" ref={root} aria-labelledby="cl-title">
      <h2 className="cl-title" id="cl-title">Right now, someone is looking at your layout. Make sure it’s the live one.</h2>
      <div className="cl-grid">
        <div className="cl-side">
          <p className="cl-lede">Tell us where to call. We’ll collect your layout PDF and have it live the next day.</p>
          <a className="cl-demo" href={DEMO_URL}>
            <span>Or open a live project first</span>
            <span className="cl-demo-host">demo.xploresft.com</span>
          </a>
          <div className="cl-reach">
            <a href={`tel:${CONTACT_PHONE.replace(/\s/g, '')}`}>{CONTACT_PHONE}</a>
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </div>
        </div>
        <div className="cl-form">
          <LeadForm />
        </div>
      </div>
    </section>
  )
}
