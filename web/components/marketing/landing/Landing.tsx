'use client'

import { useEffect } from 'react'
import Lenis from '@studio-freight/lenis'
import { gsap, ScrollTrigger, HOLD, rests } from './motion'
import Nav from './Nav'
import Hero from './Hero'
import Pain from './Pain'
import PdfToLive from './PdfToLive'
import BuyerRail from './BuyerRail'
import LiveSync from './LiveSync'
import Leads from './Leads'
import YourBrand from './YourBrand'
import Setup from './Setup'
import Objections from './Objections'
import Close from './Close'
import Footer from './Footer'

export default function Landing() {
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return

    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 })
    ;(window as Window & { __lenis?: Lenis }).__lenis = lenis
    lenis.on('scroll', ScrollTrigger.update)
    const tick = (t: number) => lenis.raf(t * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)

    // Pins measure layout — re-measure once web fonts and lazy images settle.
    const refresh = () => ScrollTrigger.refresh()
    document.fonts?.ready.then(refresh)
    window.addEventListener('load', refresh)

    // ── Soft catch: a fast swipe that crosses a scene's finished state eases
    // to a stop inside that scene's hold; the swipe's leftover momentum is
    // absorbed, and the next deliberate swipe carries on. Wheel/trackpad only —
    // native touch momentum can't be caught cleanly, phones get the hold alone.
    const w = window as Window & { __mkJump?: number }
    let lastWheel = 0
    let catching = false
    let prev: number = lenis.scroll
    const onWheel = (e: WheelEvent) => {
      lastWheel = performance.now()
      if (catching) e.preventDefault()
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    // The catch is a beat, never a lock: once the ease settles, scrolling
    // resumes after a short pause in input OR at most 300 ms later even if the
    // wheel/trackpad is still streaming (continuous scrolling, momentum tails).
    let settledAt = 0
    let safety = 0
    const finish = () => {
      if (!catching) return
      catching = false
      window.clearTimeout(safety)
      lenis.start()
    }
    const release = () => {
      const now = performance.now()
      if (now - lastWheel > 120 || now - settledAt > 300) finish()
      else window.setTimeout(release, 40)
    }
    const catchAt = (target: number) => {
      catching = true
      safety = window.setTimeout(finish, 1200) // hard guarantee it can never stick
      lenis.stop()
      lenis.scrollTo(target, {
        force: true, duration: 0.42, easing: (t: number) => 1 - Math.pow(1 - t, 3),
        onComplete: () => { settledAt = performance.now(); release() },
      })
    }
    // velocity is a runtime field Lenis 1.0 doesn't declare in its types
    const velocityOf = (l: Lenis) => (l as unknown as { velocity: number }).velocity
    lenis.on('scroll', (l: Lenis) => {
      const y: number = l.scroll
      const v = velocityOf(l)
      const now = performance.now()
      const swiping = now - lastWheel < 250 && now - (w.__mkJump ?? -1e9) > 2000
      if (!catching && swiping && Math.abs(v) > 12) {
        const H = window.innerHeight * HOLD
        for (const st of rests) {
          const rest = st.end - H // first frame of the finished state
          if (prev < rest && y >= rest) { catchAt(Math.min(y + v * 5, rest + H * 0.6)); break }
          if (prev > st.end && y <= st.end) { catchAt(Math.max(y + v * 5, rest + H * 0.4)); break }
        }
      }
      prev = y
    })

    return () => {
      window.removeEventListener('wheel', onWheel)
      window.clearTimeout(safety)
      window.removeEventListener('load', refresh)
      gsap.ticker.remove(tick)
      lenis.destroy()
      delete (window as Window & { __lenis?: Lenis }).__lenis
    }
  }, [])

  return (
    <>
      <Nav />
      <Hero />
      <main>
        <Pain />
        <PdfToLive />
        <BuyerRail />
        <LiveSync />
        <Leads />
        <YourBrand />
        <Setup />
        <Objections />
        <Close />
      </main>
      <Footer />
    </>
  )
}
