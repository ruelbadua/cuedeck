import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export const MAX_PDF_PAGES = 300

/**
 * Draws each page of a PDF as a JPEG about `width` pixels wide and hands it over one page at a time, so a long document never
 * sits in memory all at once. The window's security rules forbid eval, so pdf.js is told not to use it.
 */
export async function renderPdfPages(
  data: Uint8Array,
  width: number,
  onPage: (page: number, total: number, jpeg: Uint8Array) => Promise<void>,
  isCancelled: () => boolean = () => false
): Promise<number> {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise
  try {
    const total = Math.min(doc.numPages, MAX_PDF_PAGES)
    for (let n = 1; n <= total; n++) {
      if (isCancelled()) break
      const page = await doc.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const scale = Math.min(width / base.width, 4000 / base.height) // sharp on the projector, never enormous
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(viewport.width))
      canvas.height = Math.max(1, Math.round(viewport.height))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('This computer could not draw the PDF page.')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height) // PDF pages are see-through until drawn on
      await page.render({ canvasContext: ctx, viewport }).promise
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.9))
      page.cleanup()
      canvas.width = 0
      if (!blob) throw new Error('A PDF page could not be saved as a picture.')
      await onPage(n, total, new Uint8Array(await blob.arrayBuffer()))
    }
    return doc.numPages
  } finally { await doc.destroy() }
}
