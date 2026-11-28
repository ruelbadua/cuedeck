import { describe, expect, it } from 'vitest'
import { allowPermission, installPermissionHandlers, isTrustedOrigin, type Trust } from '../src/main/permissions'

const trust: Trust = { devOrigin: 'http://localhost:5173', serverPort: 8686 }
describe('who is trusted', () => {
  it('CueDeck’s own windows and the local stream renderer, and nothing else', () => {
    expect(isTrustedOrigin('file:///C:/Program%20Files/CueDeck/index.html', trust)).toBe(true)
    expect(isTrustedOrigin('http://localhost:5173/#/operator', trust)).toBe(true)
    expect(isTrustedOrigin('http://127.0.0.1:8686/output?key=abc', trust)).toBe(true)
    expect(isTrustedOrigin('http://127.0.0.1:9999/output', trust)).toBe(false) // another program's port
    expect(isTrustedOrigin('http://192.168.1.5:8686/output', trust)).toBe(false) // seen from the network
    expect(isTrustedOrigin('https://example.com/', trust)).toBe(false)
    expect(isTrustedOrigin('http://localhost:5173/', { devOrigin: null, serverPort: null })).toBe(false) // not in production
    expect(isTrustedOrigin('http://127.0.0.1:8686/', { devOrigin: null, serverPort: null })).toBe(false) // server not running
    expect(isTrustedOrigin('not a url', trust)).toBe(false)
    expect(isTrustedOrigin(undefined, trust)).toBe(false)
  })
})
describe('what is allowed', () => {
  const own = 'file:///app/index.html'
  it('the camera, never the microphone', () => {
    expect(allowPermission({ permission: 'media', url: own, mediaTypes: ['video'] }, trust)).toBe(true)
    expect(allowPermission({ permission: 'media', url: own, mediaTypes: ['video', 'audio'] }, trust)).toBe(false)
    expect(allowPermission({ permission: 'media', url: own, mediaTypes: ['audio'] }, trust)).toBe(false)
    expect(allowPermission({ permission: 'media', url: own }, trust)).toBe(true) // a check with no type, used to list camera names
  })
  it('an untrusted page gets nothing, not even clipboard or the camera', () => {
    expect(allowPermission({ permission: 'media', url: 'https://evil.example/', mediaTypes: ['video'] }, trust)).toBe(false)
    expect(allowPermission({ permission: 'clipboard-sanitized-write', url: 'https://evil.example/' }, trust)).toBe(false)
  })
  it('a trusted window keeps what it already had (copy buttons and so on)', () => {
    expect(allowPermission({ permission: 'clipboard-sanitized-write', url: own }, trust)).toBe(true)
  })
  it('both handlers are installed and use the live trust (the server port can change)', () => {
    let req: ((wc: unknown, p: string, cb: (g: boolean) => void, d: { requestingUrl?: string; mediaTypes?: string[] }) => void) | null = null
    let chk: ((wc: unknown, p: string, o: string, d: { requestingUrl?: string; mediaType?: string }) => boolean) | null = null
    let port: number | null = 8686
    installPermissionHandlers({ setPermissionRequestHandler: (h) => { req = h }, setPermissionCheckHandler: (h) => { chk = h } }, () => ({ devOrigin: null, serverPort: port }))
    let granted: boolean | null = null
    req!(null, 'media', (g) => { granted = g }, { requestingUrl: 'http://127.0.0.1:8686/output', mediaTypes: ['video'] })
    expect(granted).toBe(true)
    port = 9000
    req!(null, 'media', (g) => { granted = g }, { requestingUrl: 'http://127.0.0.1:8686/output', mediaTypes: ['video'] })
    expect(granted).toBe(false)
    expect(chk!(null, 'media', 'file://', { requestingUrl: 'file:///app/index.html', mediaType: 'video' })).toBe(true)
    expect(chk!(null, 'media', 'file://', { requestingUrl: 'file:///app/index.html', mediaType: 'audio' })).toBe(false)
  })
})
