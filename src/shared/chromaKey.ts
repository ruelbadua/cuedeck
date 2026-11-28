/**
 * Chroma key (green screen): makes one colour of the camera picture see-through so the slides show behind the person.
 * `startChromaKey` is self-contained on purpose (no imports, nothing from outside the function): the stream's output page
 * is a plain web page and includes the very same function as text, so the projector, the operator's monitor and the stream
 * key the picture identically.
 */
export interface ChromaKey {
  on: boolean
  color: string // #rrggbb of the screen behind the person
  similarity: number // 1..100: how close to the colour still counts as background
  smoothness: number // 0..100: how soft the edge is
  spill: number // 0..100: how much green glow on the person is removed
}
export const DEFAULT_CHROMA: ChromaKey = { on: false, color: '#00b140', similarity: 40, smoothness: 10, spill: 30 }

const HEX = /^#[0-9a-f]{6}$/i
const int = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi
export function isChromaKey(x: unknown): x is ChromaKey {
  if (typeof x !== 'object' || x === null) return false
  const c = x as Record<string, unknown>
  return typeof c.on === 'boolean' && typeof c.color === 'string' && HEX.test(c.color) && int(c.similarity, 1, 100) && int(c.smoothness, 0, 100) && int(c.spill, 0, 100)
}

/** The numbers the shader uses: the key colour as 0..1 RGB and the thresholds in colour-difference units. */
export function chromaUniforms(k: Pick<ChromaKey, 'color' | 'similarity' | 'smoothness' | 'spill'>): { key: [number, number, number]; similarity: number; smoothness: number; spill: number } {
  const n = (i: number) => parseInt(k.color.slice(i, i + 2), 16) / 255
  return { key: [n(1), n(3), n(5)], similarity: (k.similarity / 100) * 0.4, smoothness: (k.smoothness / 100) * 0.2 + 0.001, spill: (k.spill / 100) * 0.3 + 0.001 }
}

/**
 * Draws `video` into `canvas` with the key colour made see-through, on every new camera frame, until the returned function is
 * called. Reads the settings through `get` each frame, so changes show at once. Returns null if this computer has no WebGL
 * (the caller then shows the camera unkeyed).
 */
export function startChromaKey(video: HTMLVideoElement, canvas: HTMLCanvasElement, get: () => { key: [number, number, number]; similarity: number; smoothness: number; spill: number }): (() => void) | null {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true })
  if (!gl) return null
  const vs = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2((p.x+1.)/2.,(1.-p.y)/2.);gl_Position=vec4(p,0.,1.);}'
  // Distance in the colour (Cb/Cr) plane, so shadows on the green screen key as well as the bright parts.
  const fs = 'precision mediump float;varying vec2 uv;uniform sampler2D t;uniform vec3 k;uniform float sim;uniform float smo;uniform float spl;' +
    'vec2 cc(vec3 c){return vec2(dot(c,vec3(-0.169,-0.331,0.5)),dot(c,vec3(0.5,-0.419,-0.081)));}' +
    'void main(){vec4 c=texture2D(t,uv);float d=distance(cc(c.rgb),cc(k));float a=smoothstep(sim,sim+smo,d);' +
    'float s=clamp((d-sim)/spl,0.,1.);float l=dot(c.rgb,vec3(0.2126,0.7152,0.0722));vec3 o=mix(vec3(l),c.rgb,s*s);gl_FragColor=vec4(o*a,a);}'
  const sh = (type: number, src: string) => { const s = gl.createShader(type); if (!s) return null; gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null }
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs)
  const prog = gl.createProgram()
  if (!v || !f || !prog) return null
  gl.attachShader(prog, v); gl.attachShader(prog, f); gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'p')
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  const uK = gl.getUniformLocation(prog, 'k'), uS = gl.getUniformLocation(prog, 'sim'), uM = gl.getUniformLocation(prog, 'smo'), uP = gl.getUniformLocation(prog, 'spl')
  let stopped = false, handle = 0
  const vf = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (h: number) => void }
  const draw = () => {
    if (stopped) return
    if (video.videoWidth > 0) {
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { canvas.width = video.videoWidth; canvas.height = video.videoHeight }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
      const u = get()
      gl.uniform3f(uK, u.key[0], u.key[1], u.key[2]); gl.uniform1f(uS, u.similarity); gl.uniform1f(uM, u.smoothness); gl.uniform1f(uP, u.spill)
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    handle = vf.requestVideoFrameCallback ? vf.requestVideoFrameCallback(draw) : requestAnimationFrame(draw)
  }
  draw()
  return () => {
    stopped = true
    if (vf.cancelVideoFrameCallback) vf.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
