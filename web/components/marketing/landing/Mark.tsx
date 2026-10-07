import { useId } from 'react'

/**
 * The BookSFT mark, traced from the brand artwork (1021 × 1097): a layout
 * tile resting on its shadow tile, with one plot — the black square — in it.
 * Layers carry classes so scenes can pull them apart.
 */
export default function Mark({ className, title, part = 'all' }: { className?: string; title?: string; part?: 'all' | 'back' | 'front' }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className={className} viewBox="0 0 1021 1097" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <defs>
        <linearGradient id={`f${id}`} x1="0.12" y1="0.92" x2="0.92" y2="0.18">
          <stop offset="0" stopColor="#0f5a4a" />
          <stop offset="0.48" stopColor="#13806a" />
          <stop offset="0.66" stopColor="#24a184" />
          <stop offset="0.72" stopColor="#1c9a7f" />
          <stop offset="1" stopColor="#14b896" />
        </linearGradient>
      </defs>
      {part !== 'front' && <polygon className="mk-mark__back" points="0,560 454,1097 1002,652 548,115" fill="#1a7a66" />}
      {part !== 'back' && <g className="mk-mark__front">
        <polygon points="18,443 472,980 1020,535 566,0" fill={`url(#f${id})`} />
        <g className="mk-mark__plot">
          <polygon points="448,484 531,416 595,492 512,559" fill="#0b4a3e" />
          <polygon className="mk-mark__hole" points="457,492 523,439 579,505 512,559" fill="#030807" />
        </g>
      </g>}
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={`mk-wordmark ${className ?? ''}`}>
      <Mark className="mk-wordmark__mark" />
      <span className="mk-wordmark__text">
        Book<span>SFT</span>
      </span>
    </span>
  )
}
