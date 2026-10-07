'use client'

import { useEffect, type RefObject } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin'
import { CustomEase } from 'gsap/CustomEase'

gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin, CustomEase)

// House curves: "settle" lands like paper on a desk, "snap" is a decisive tap.
CustomEase.create('settle', 'M0,0 C0.16,0.84 0.28,1 1,1')
CustomEase.create('snap', 'M0,0 C0.6,0 0.12,1 1,1')

export { gsap, ScrollTrigger, SplitText }

export interface SceneEnv {
  /** Viewport is at least tablet-landscape wide. */
  wide: boolean
}

/**
 * Builds a scene's choreography inside a gsap.context scoped to `scope`, only
 * when the visitor allows motion. Every scene's markup is authored in its END
 * state, so reduced-motion and no-JS visitors get the finished page.
 */
export function useScene(scope: RefObject<HTMLElement | null>, build: (env: SceneEnv) => void | (() => void)) {
  useEffect(() => {
    if (!scope.current) return
    let ctx: gsap.Context | null = null
    let cancelled = false
    // Split text into lines only once the web fonts are in, so the lines the
    // animation measures are the lines the reader sees at rest. Scenes share one
    // fonts.ready promise, so they still start in page order (pins need that).
    const start = () => {
      if (cancelled || !scope.current) return
      ctx = gsap.context(() => {
        const mm = gsap.matchMedia()
        mm.add(
          { motion: '(prefers-reduced-motion: no-preference)', wide: '(min-width: 900px)' },
          (c) => {
            const { motion, wide } = c.conditions as { motion: boolean; wide: boolean }
            if (!motion) return
            return build({ wide })
          },
        )
      }, scope)
      ScrollTrigger.refresh()
    }
    if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(start)
    else start()
    return () => {
      cancelled = true
      ctx?.revert()
      const alive = new Set(ScrollTrigger.getAll())
      rests.forEach((st) => { if (!alive.has(st)) rests.delete(st) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/** Scroll the page (through Lenis when present) to an element. */
export function scrollToId(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  const w = window as Window & { __lenis?: { scrollTo: (t: Element, o?: object) => void }; __mkJump?: number }
  w.__mkJump = performance.now() // a deliberate jump must not be "caught" on the way
  if (w.__lenis) w.__lenis.scrollTo(el, { duration: 1.6 })
  else el.scrollIntoView({ behavior: 'smooth' })
}

// ── Rest states ──────────────────────────────────────────────────────────
// Every pinned scene ends on a finished frame and then holds still for a
// third of a screen of scrolling, so the finished state is actually seen.
// The Landing catcher eases fast swipes to a stop inside that hold.
export const HOLD = 1 / 3
export const HOLD_PCT = 100 * HOLD
export const rests = new Set<ScrollTrigger>()

/** Append the still hold to a pinned scene whose motion spans `scenePct`% of the viewport. */
export function hold(tl: gsap.core.Timeline, scenePct: number) {
  tl.to({}, { duration: (tl.duration() * HOLD_PCT) / scenePct })
  if (tl.scrollTrigger) rests.add(tl.scrollTrigger)
}

