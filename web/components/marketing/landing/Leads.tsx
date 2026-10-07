'use client'

import { useRef } from 'react'
import { gsap, useScene, hold, HOLD_PCT } from './motion'

const LEADS = [
  { name: 'Ravi Kumar', plot: 'Plot 121', size: '30 × 65 ft, west facing', ask: 'Site visit on Saturday, 11 am', when: '2 min ago' },
  { name: 'Anjali Rao', plot: 'Plot 17', size: '40 × 55 ft, north facing', ask: 'Wants the corner. Call after 6 pm', when: '14 min ago' },
  { name: 'Anil Menon', plot: 'Plot 160', size: '4,407 sq ft, west facing', ask: 'Calling from Dubai, wants the 360°', when: '38 min ago' },
  { name: 'Venkatesh (broker)', plot: 'Plot 43', size: '40 × 55 ft, south facing', ask: 'Client ready with token amount', when: '1 hr ago' },
]

export default function Leads() {
  const root = useRef<HTMLElement>(null)

  useScene(root, ({ wide }) => {
    const q = gsap.utils.selector(root)
    const rows = q('.ld-row') as HTMLElement[]
    // Desktop: the copy and inbox arrive while the section scrolls in, so the
    // pin opens on a finished frame and the first lead lands almost at once.
    // Phone (not pinned) keeps its single reveal as before.
    const o = wide ? 0.18 : 0
    const scene = 135
    if (wide) {
      gsap.timeline({ scrollTrigger: { trigger: root.current, start: 'top 75%', end: 'top 5%', scrub: true } })
        .from(q('.ld-copy > *'), { y: 50, autoAlpha: 0, stagger: 0.12, duration: 0.5, ease: 'power3.out' }, 0)
        .from(q('.ld-inbox'), { x: 120, autoAlpha: 0, duration: 0.6, ease: 'power3.out' }, 0.2)
    }
    const tl = gsap.timeline({
      scrollTrigger: { trigger: root.current, start: wide ? 'top top' : 'top 92%', end: wide ? `+=${scene + HOLD_PCT}%` : 'bottom 80%', scrub: 0.6, pin: wide, invalidateOnRefresh: true },
    })
    if (!wide) {
      tl.from(q('.ld-copy > *'), { y: 50, autoAlpha: 0, stagger: 0.05, duration: 0.2, ease: 'power3.out' }, 0)
        .from(q('.ld-inbox'), { x: 120, autoAlpha: 0, duration: 0.2, ease: 'power3.out' }, 0.05)
    }
    rows.forEach((r, i) => {
      tl.from(r, {
        x: () => (wide ? -window.innerWidth * 0.55 : -60), y: (i % 2 ? -1 : 1) * 120, rotate: (i % 2 ? 7 : -9), scale: 0.86, autoAlpha: 0,
        duration: 0.22, ease: 'power3.out',
      }, 0.22 - o + i * 0.14)
      tl.fromTo(r.querySelector('.ld-new'), { autoAlpha: 0, scale: 0.5 }, { autoAlpha: 1, scale: 1, duration: 0.05, ease: 'back.out(3)' }, 0.38 - o + i * 0.14)
    })
    tl.fromTo(q('.ld-total b'), { innerText: 0 }, { innerText: 4, snap: { innerText: 1 }, duration: 0.56, ease: 'none' }, 0.22 - o)
    if (wide) hold(tl, scene)
  })

  return (
    <section className="ld" ref={root} aria-labelledby="ld-title">
      <div className="ld-copy">
        <h2 id="ld-title">Every enquiry arrives with the plot attached.</h2>
        <p>
          Your team calls back knowing the plot, the size, the facing and what the buyer wants. Warm leads, not
          “hello, who is this?”
        </p>
      </div>
      <div className="ld-inbox">
        <div className="ld-inbox-top">
          <p>Enquiries</p>
          <p className="ld-total"><b>4</b> new today</p>
        </div>
        {LEADS.map((l) => (
          <article key={l.name} className="ld-row">
            <div className="ld-who">
              <p className="ld-name">{l.name}</p>
              <p className="ld-ask">{l.ask}</p>
            </div>
            <div className="ld-plot">
              <p>{l.plot}</p>
              <p>{l.size}</p>
            </div>
            <p className="ld-when">{l.when}</p>
            <span className="ld-new" aria-hidden="true" />
          </article>
        ))}
      </div>
    </section>
  )
}
