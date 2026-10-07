'use client'

import { useEffect, useRef } from 'react'
import { Wordmark } from './Mark'
import { ScrollTrigger, scrollToId } from './motion'
import { DEMO_URL } from './links'

export default function Nav() {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Step aside while reading down, come back the moment they scroll up.
    const st = ScrollTrigger.create({
      start: 0, end: 'max',
      onUpdate: (self) => {
        el.classList.toggle('is-solid', self.scroll() > 40)
        el.classList.toggle('is-away', self.direction === 1 && self.scroll() > 400)
      },
    })
    return () => st.kill()
  }, [])

  return (
    <nav className="nv" ref={ref} aria-label="Main">
      <a href="/" className="nv-brand" aria-label="BookSFT home">
        <Wordmark />
      </a>
      <div className="nv-links">
        <a href={DEMO_URL} className="nv-link">Live demo</a>
        <a href="#contact" className="mk-btn mk-btn--solid mk-btn--sm" onClick={(e) => { e.preventDefault(); scrollToId('contact') }}>
          Get my layout live
        </a>
      </div>
    </nav>
  )
}
