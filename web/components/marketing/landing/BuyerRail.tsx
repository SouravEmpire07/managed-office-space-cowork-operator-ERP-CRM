'use client'

import { useRef } from 'react'
import { gsap, ScrollTrigger, useScene, HOLD, rests } from './motion'

const PANELS = [
  { img: 'carousel', url: 'cedarline.xploresft.com', title: 'Your brand, front and centre.', line: 'Every project you’re selling, on your own address.' },
  { img: 'project', url: 'cedarline.xploresft.com/cedar-meadows', title: 'A first impression worth the drive.', line: 'The layout lifts off the land as they scroll.' },
  { img: 'plan', url: '…/cedar-meadows/plan', title: 'Green means go.', line: 'Every plot’s status in colour, and it changes the moment yours does.' },
  { img: 'popup', url: '…/cedar-meadows/plan', title: 'The all-in price. Itemised.', line: 'Premiums, charges, stamp duty. Nobody has to call to ask for the price.' },
  { img: 'tour', url: '…/plot/121', title: 'Stand on the plot.', line: 'A 360° view from the land itself, from anywhere in the world.' },
  { img: 'plot', url: '…/plot/121', title: 'Every side, measured.', line: 'Dimensions, facing, survey number and what lies on each boundary.' },
  { img: 'docs', url: '…/cedar-meadows/documents', title: 'Approvals in one tap.', line: 'Layout approval, title opinion, price list and brochure, ready to download.' },
  { img: 'map', url: 'cedarline.xploresft.com/map', title: '12 minutes to the airport. Shown, not claimed.', line: 'Real routes to the places your buyers care about, with photos.' },
]

export default function BuyerRail() {
  const root = useRef<HTMLElement>(null)

  useScene(root, ({ wide }) => {
    if (!wide) return
    const q = gsap.utils.selector(root)
    root.current!.classList.add('is-live')
    const track = q('.br-track')[0] as HTMLElement
    const distance = () => track.scrollWidth - window.innerWidth

    const holdPx = () => window.innerHeight * HOLD
    const move = gsap.timeline({
      scrollTrigger: {
        trigger: root.current, start: 'top top', end: () => '+=' + (distance() + holdPx()), scrub: 0.6, pin: true, invalidateOnRefresh: true,
      },
    })
    move.to(track, { x: () => -distance(), ease: 'none', duration: 1 })
    // the last screen rests for a third of a viewport before the page moves on
    move.to({}, { duration: holdPx() / Math.max(1, distance()) })
    if (move.scrollTrigger) rests.add(move.scrollTrigger)

    ;(q('.br-panel') as HTMLElement[]).forEach((panel) => {
      const shot = panel.querySelector('.br-shot img')
      const words = panel.querySelectorAll('.br-title, .br-line')
      gsap.fromTo(shot, { xPercent: -8, scale: 1.12 }, {
        xPercent: 8, scale: 1.12, ease: 'none',
        scrollTrigger: { trigger: panel, containerAnimation: move, start: 'left right', end: 'right left', scrub: true },
      })
      gsap.from(words, {
        y: 40, autoAlpha: 0, stagger: 0.08, ease: 'power3.out',
        scrollTrigger: { trigger: panel, containerAnimation: move, start: 'left 70%', end: 'left 35%', scrub: true },
      })
    })
    gsap.from(q('.br-head > *'), { y: 50, autoAlpha: 0, stagger: 0.1, scrollTrigger: { trigger: root.current, start: 'top 70%', end: 'top 20%', scrub: true } })
    ScrollTrigger.refresh()
    return () => root.current?.classList.remove('is-live')
  })

  return (
    <section className="br" ref={root} aria-labelledby="br-title">
      <div className="br-track">
        <div className="br-head">
          <h2 id="br-title">Here’s what your buyer does at 11 pm.</h2>
          <p>Without calling you.</p>
        </div>
        {PANELS.map((p) => (
          <article key={p.img} className="br-panel">
            <div className="br-device">
              <div className="br-chrome"><i /><i /><i /><span>{p.url}</span></div>
              <div className="br-shot">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/marketing/screens/${p.img}.webp`} alt="" width={1440} height={900} loading="lazy" decoding="async" />
              </div>
            </div>
            <h3 className="br-title">{p.title}</h3>
            <p className="br-line">{p.line}</p>
          </article>
        ))}
      </div>
    </section>
  )
}
