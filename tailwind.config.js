const v = (name) => `rgb(var(${name}) / <alpha-value>)`
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Every colour is a CSS variable so the dark and light themes (and the accent) swap without touching components.
        base: v('--c-base'), panel: v('--c-panel'), raised: v('--c-raised'), line: v('--c-line'),
        ink: v('--c-ink'), muted: v('--c-muted'),
        preview: v('--accent-rgb'), onaccent: v('--on-accent-rgb'),
        live: v('--c-live'), ok: v('--c-ok'), warn: v('--c-warn')
      },
      fontFamily: { sans: ['"Inter Variable"', '"Segoe UI Variable Text"', '"Segoe UI"', 'system-ui', 'sans-serif'] },
      boxShadow: {
        card: '0 1px 2px rgb(0 0 0 / .18), 0 1px 1px rgb(0 0 0 / .12)',
        pop: '0 24px 60px -12px rgb(0 0 0 / .55), 0 0 0 1px rgb(var(--c-line) / .9)'
      },
      borderRadius: { xl: '14px' }
    }
  },
  plugins: []
}
