'use client'

import { useRef } from 'react'
import { gsap, SplitText, useScene, hold, HOLD_PCT } from './motion'

type Msg = { from: string; text: string; time: string; mine?: boolean }

// One evening in a plotted developer's sales phone.
const MSGS: Msg[] = [
  { from: 'Ramesh K', text: 'Sir is 42 still available?', time: '9:41 pm' },
  { from: 'Broker Venkatesh', text: 'Send latest price list pls', time: '9:43 pm' },
  { from: 'Pruthvi', text: 'East facing plots any left?', time: '9:44 pm' },
  { from: 'Anil (NRI)', text: 'Can you share location pin', time: '9:46 pm' },
  { from: 'You', text: 'Will check and revert sir', time: '9:47 pm', mine: true },
  { from: 'Ramesh K', text: '42??', time: '9:52 pm' },
  { from: 'Suresh (Sales)', text: 'Plot 23 gone? Customer is standing at site', time: '9:55 pm' },
  { from: 'Kavya', text: 'Brochure please', time: '9:58 pm' },
  { from: 'Broker Venkatesh', text: 'My client wants corner. Rate for 30x40?', time: '10:03 pm' },
  { from: 'Mohammed', text: 'Is the layout approved?', time: '10:06 pm' },
  { from: 'Pruthvi', text: 'Hello?', time: '10:11 pm' },
  { from: 'Deepak', text: 'What is final all-in price for 30x50', time: '10:14 pm' },
  { from: 'Suresh (Sales)', text: 'Sent Rev 6 by mistake, use Rev 7', time: '10:20 pm' },
  { from: 'Lakshmi', text: 'Site visit Sunday possible?', time: '10:26 pm' },
  { from: 'Anil (NRI)', text: 'I am in Dubai, how do I see the plots?', time: '10:31 pm' },
  { from: 'Ramesh K', text: 'Sir please reply', time: '10:38 pm' },
  { from: 'Harish', text: 'Loan available for these plots?', time: '10:44 pm' },
  { from: 'Kavya', text: 'Which plots are near the park?', time: '10:51 pm' },
  { from: 'Broker Venkatesh', text: 'Customer ready to pay token tomorrow, which nos open?', time: '11:02 pm' },
  { from: 'Mohammed', text: 'Any documents I can check?', time: '11:15 pm' },
  { from: 'Deepak', text: 'Distance to airport?', time: '11:23 pm' },
  { from: 'Broker Ravi', text: 'Plots near main road?', time: '11:26 pm' },
  { from: 'Sunil', text: 'Is there a clubhouse?', time: '11:29 pm' },
  { from: 'Suresh (Sales)', text: 'Who sold 31?? It was on hold', time: '11:31 pm' },
  { from: 'Meena', text: 'Maintenance charges?', time: '11:33 pm' },
  { from: 'Broker Venkatesh', text: 'Old PDF shows 17 available. Is it?', time: '11:36 pm' },
  { from: 'Farhan', text: 'Any 40x60 left?', time: '11:39 pm' },
  { from: 'Divya', text: 'Location not received', time: '11:41 pm' },
  { from: 'Kiran', text: 'Can I see 23 tomorrow', time: '11:44 pm' },
  { from: 'Arjun', text: 'Hello sir', time: '11:47 pm' },
  { from: 'Ramesh K', text: 'Sir?', time: '11:51 pm' },
  { from: 'Ramesh K', text: 'Ok sir, found another layout. Thanks', time: '11:58 pm' },
]

// Deterministic scatter so server and client agree.
const lane = (i: number) => (i * 37) % 62
const tilt = (i: number) => ((i * 53) % 9) - 4

export default function Pain() {
  const root = useRef<HTMLElement>(null)

  useScene(root, ({ wide }) => {
    const q = gsap.utils.selector(root)
    root.current!.classList.add('is-live')
    const field = q('.px-field')[0] as HTMLElement
    const count = q('.px-count b')[0] as HTMLElement
    const final = q('.px-final')[0] as HTMLElement
    const split = SplitText.create(final, { type: 'words', mask: 'words' })

    const bubbles = q('.px-bubble') as HTMLElement[]
    const gap = wide ? 78 : 70
    bubbles.forEach((b, i) => gsap.set(b, { top: `calc(100vh + ${i * gap}px)`, left: `${lane(i)}%`, rotate: tilt(i) }))
    const travel = () => bubbles.length * gap + window.innerHeight * 1.2

    // The quote rises in while the section scrolls up from below, so it is
    // already standing when the scene pins — never a stretch of empty black.
    gsap.timeline({ scrollTrigger: { trigger: root.current, start: 'top 75%', end: 'top 10%', scrub: true } })
      .from(q('.px-quote'), { autoAlpha: 0, y: 40, duration: 0.6, ease: 'power2.out' }, 0)
      .from(q('.px-lede'), { autoAlpha: 0, y: 20, duration: 0.4 }, 0.4)

    const counter = { n: 0 }
    const tl = gsap.timeline({
      scrollTrigger: { trigger: root.current, start: 'top top', end: `+=${(wide ? 320 : 260) + HOLD_PCT}%`, scrub: 0.5, pin: true, invalidateOnRefresh: true },
    })
    tl.to(field, { y: () => -travel(), duration: 0.72, ease: 'power2.in' }, 0.06)
      .to(counter, { n: 147, duration: 0.72, ease: 'power2.in', onUpdate: () => { count.textContent = String(Math.round(counter.n)) } }, 0.06)
      .to(q('.px-copy, .px-count'), { autoAlpha: 0, y: -40, duration: 0.08 }, 0.8)
      .from(split.words, { yPercent: 110, duration: 0.1, stagger: 0.008, ease: 'power3.out' }, 0.86)

    hold(tl, wide ? 320 : 260)
    return () => { split.revert(); root.current?.classList.remove('is-live') }
  })

  return (
    <section className="px" ref={root} aria-labelledby="px-quote">
      <div className="px-copy">
        <p className="px-quote" id="px-quote">“Sir, is 42 still available?”</p>
        <p className="px-lede">
          Your sales team answers it forty times a day. By hand. On WhatsApp. After dinner.
        </p>
      </div>
      <p className="px-count" aria-hidden="true"><b>147</b> unread</p>
      <div className="px-field" aria-hidden="true">
        {MSGS.map((m, i) => (
          <div key={i} className={`px-bubble${m.mine ? ' px-bubble--mine' : ''}`}>
            {!m.mine && <span className="px-from">{m.from}</span>}
            <span className="px-text">{m.text}</span>
            <span className="px-time">{m.time}{m.mine && <i className="px-ticks" />}</span>
          </div>
        ))}
      </div>
      <p className="px-final">The buyer you didn’t answer bought the layout next door.</p>
    </section>
  )
}
