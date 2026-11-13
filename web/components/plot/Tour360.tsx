'use client'

import { useEffect, useRef, useState } from 'react'
import 'pannellum/build/pannellum.css'

interface Props {
  tourUrl: string
}

export default function Tour360({ tourUrl }: Props) {
  const sectionRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<import('pannellum').Viewer | null>(null)
  const [isLoaded, setIsLoaded] = useState(false)
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    const section = sectionRef.current
    if (!section) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !viewerRef.current) {
          initViewer()
        }
      },
      { threshold: 0.2 }
    )

    observer.observe(section)
    return () => observer.disconnect()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourUrl])

  // Guards for the async import below: `initStarted` stops a second observer hit
  // (scroll away + back before the chunk loads) from creating a 2nd viewer, and
  // `mounted` stops a viewer being built on a detached node after unmount (it
  // would never be destroyed — leaked WebGL context + auto-rotate loop).
  const initStarted = useRef(false)
  const mounted = useRef(true)

  async function initViewer() {
    if (!containerRef.current || initStarted.current) return
    initStarted.current = true

    try {
      // pannellum's build is a plain browser script: importing it only registers
      // window.pannellum and exports nothing, so the API must be read off window.
      await import('pannellum')
      const pannellum = (window as Window & { pannellum?: typeof import('pannellum') }).pannellum
      if (!pannellum) throw new Error('pannellum did not register')
      if (!mounted.current || !containerRef.current) return

      viewerRef.current = pannellum.viewer(containerRef.current, {
        type: 'equirectangular',
        panorama: tourUrl,
        autoLoad: true,
        autoRotate: -2,
        showFullscreenCtrl: true,
        showZoomCtrl: false,
        showControls: true,
        hfov: 100,
        minHfov: 50,
        maxHfov: 120,
      })
      viewerRef.current.on('error', () => setHasError(true))

      setIsLoaded(true)
    } catch {
      setHasError(true)
    }
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      viewerRef.current?.destroy()
      viewerRef.current = null
    }
  }, [])

  return (
    <div ref={sectionRef} className="space-y-3">
      <h2 className="text-lg font-semibold text-neutral-900">360° Tour</h2>

      <div className="relative aspect-video rounded-lg overflow-hidden bg-neutral-100">
        {hasError ? (
          <div className="absolute inset-0 flex items-center justify-center text-neutral-400 text-sm">
            360° tour unavailable
          </div>
        ) : (
          <>
            {!isLoaded && (
              <div className="absolute inset-0 flex items-center justify-center z-10">
                <div className="flex flex-col items-center gap-3 text-neutral-500">
                  <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.069A1 1 0 0121 8.882v6.236a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h10a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
                  </svg>
                  <span className="text-sm">Scroll to load 360° tour</span>
                </div>
              </div>
            )}
            <div ref={containerRef} className="w-full h-full" />
          </>
        )}
      </div>
    </div>
  )
}
