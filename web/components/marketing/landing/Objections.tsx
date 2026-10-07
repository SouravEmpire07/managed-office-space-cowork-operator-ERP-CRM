'use client'

import { useRef, useState } from 'react'
import { gsap, useScene } from './motion'

const QA = [
  { q: 'My sales team isn’t techy.', a: 'If they can send a WhatsApp, they can mark a plot sold. One tap, from their phone.' },
  { q: 'My layout keeps changing.', a: 'Send us the new one. We remap it, and every link you’ve already shared shows the new layout.' },
  { q: 'What about my brokers?', a: 'Give them your live link instead of a PDF. They always sell from today’s layout and today’s prices.' },
  { q: 'I already have a website.', a: 'Keep it. Link your live site plan from it, or use BookSFT on your own address.' },
  { q: 'Will buyers actually use it?', a: 'They already search at night. This time they find the plot, the price and the approvals instead of a phone number.' },
  { q: 'How long until we’re live?', a: 'Most layouts go live the day after we receive the PDF. We do the mapping, you check it.' },
]

export default function Objections() {
  const root = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(0)

  useScene(root, () => {
    const q = gsap.utils.selector(root)
    gsap.from(q('.ob-title'), { y: 50, autoAlpha: 0, scrollTrigger: { trigger: root.current, start: 'top 80%', end: 'top 50%', scrub: true } })
    gsap.from(q('.ob-item'), { y: 40, autoAlpha: 0, stagger: 0.08, scrollTrigger: { trigger: q('.ob-list')[0], start: 'top 85%', end: 'top 45%', scrub: true } })
  })

  return (
    <section className="ob" ref={root} aria-labelledby="ob-title">
      <h2 className="ob-title" id="ob-title">You’re probably thinking…</h2>
      <div className="ob-list">
        {QA.map((item, i) => {
          const isOpen = open === i
          return (
            <div key={item.q} className={`ob-item${isOpen ? ' is-open' : ''}`}>
              <button type="button" className="ob-q" aria-expanded={isOpen} aria-controls={`ob-a-${i}`} onClick={() => setOpen(isOpen ? -1 : i)}>
                <span>{item.q}</span>
                <span className="ob-sign" aria-hidden="true" />
              </button>
              <div className="ob-a" id={`ob-a-${i}`} role="region">
                <p>{item.a}</p>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
