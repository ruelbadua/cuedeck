/**
 * Web content on a slide is shown in a frame, and many sites (Canva, Google Docs, YouTube watch pages) forbid that with
 * X-Frame-Options or a CSP "frame-ancestors" rule, which leaves a blank white box. For frames only, we drop those two rules.
 * The sandbox on the frame still applies, and only https pages the operator typed in are ever framed.
 */
export type Headers = Record<string, string[]>

export function relaxFraming(headers: Headers): Headers {
  const out: Headers = {}
  for (const [name, values] of Object.entries(headers)) {
    const n = name.toLowerCase()
    if (n === 'x-frame-options') continue
    if (n === 'content-security-policy' || n === 'content-security-policy-report-only') {
      const cleaned = values
        .map((v) => v.split(';').map((d) => d.trim()).filter((d) => d && !/^frame-ancestors(\s|$)/i.test(d)).join('; '))
        .filter((v) => v.length > 0)
      if (cleaned.length) out[name] = cleaned
      continue
    }
    out[name] = values
  }
  return out
}
