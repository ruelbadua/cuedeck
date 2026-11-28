import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { ANIMATION_KEYFRAMES_CSS } from '../src/shared/animation'

const names = (css: string): string[] => [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]).sort()
describe('animation keyframes', () => {
  it('the app stylesheet defines every keyframe the browser-source page does', () => {
    const app = readFileSync(new URL('../src/renderer/src/index.css', import.meta.url), 'utf8')
    for (const n of names(ANIMATION_KEYFRAMES_CSS)) expect(names(app)).toContain(n)
  })
})
