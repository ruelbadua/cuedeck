/** Where a permission request comes from, as far as CueDeck trusts it. */
export interface Trust { devOrigin: string | null; serverPort: number | null }

/**
 * CueDeck's own windows (loaded from files, or from the dev server while developing) and the hidden window that draws the stream
 * (loaded from the built-in server on this computer) are trusted. Nothing else ever is.
 */
export function isTrustedOrigin(url: string | undefined | null, t: Trust): boolean {
  if (!url) return false
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (u.protocol === 'file:') return true
  if (t.devOrigin !== null && u.origin === t.devOrigin) return true
  if (t.serverPort !== null && u.protocol === 'http:' && u.hostname === '127.0.0.1' && Number(u.port) === t.serverPort) return true
  return false
}

export interface PermissionAsk { permission: string; url?: string | null; mediaTypes?: string[] }

/**
 * Camera yes, microphone never: the room sound comes from the mixer, and a camera's own microphone would feed back through the speakers.
 * Everything else a trusted window already did stays allowed; an untrusted origin gets nothing.
 */
export function allowPermission(ask: PermissionAsk, t: Trust): boolean {
  if (!isTrustedOrigin(ask.url, t)) return false
  if (ask.permission === 'midiSysex') return false // MIDI control only needs notes and controllers, never device-level messages
  if (ask.permission === 'media') return !ask.mediaTypes || ask.mediaTypes.every((m) => m === 'video')
  return true
}

interface SessionLike {
  setPermissionRequestHandler(h: (wc: unknown, permission: string, callback: (granted: boolean) => void, details: { requestingUrl?: string; mediaTypes?: string[] }) => void): void
  setPermissionCheckHandler(h: (wc: unknown, permission: string, requestingOrigin: string, details: { requestingUrl?: string; mediaType?: string }) => boolean): void
}

export function installPermissionHandlers(session: SessionLike, trust: () => Trust): void {
  session.setPermissionRequestHandler((_wc, permission, callback, details) => callback(allowPermission({ permission, url: details.requestingUrl, mediaTypes: details.mediaTypes }, trust())))
  // Asked before a request: listing camera names needs this to say yes.
  session.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) =>
    allowPermission({ permission, url: details.requestingUrl ?? requestingOrigin, mediaTypes: details.mediaType ? [details.mediaType] : undefined }, trust()))
}
