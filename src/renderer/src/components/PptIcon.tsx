import type { CSSProperties } from 'react'

/** A small "slide file" badge marking presentations brought in from PowerPoint: a page with a folded corner and a bold P. */
export function PptIcon({ size = 16, className = '', style }: { size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className} style={style} fill="none">
      <path d="M6 2.75h8.5L19.25 7.5V20a1.25 1.25 0 0 1-1.25 1.25H6A1.25 1.25 0 0 1 4.75 20V4A1.25 1.25 0 0 1 6 2.75Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M14.25 2.9V7.75h4.85" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="2" y="10" width="11" height="9" rx="2" fill="currentColor" />
      <path d="M5.6 17v-5h2.1a1.55 1.55 0 0 1 0 3.1H5.6" stroke="rgb(var(--c-panel))" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
