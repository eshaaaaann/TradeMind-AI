import { useEffect, useRef, useState } from 'react'
import { LogoMark } from './Logo'

/*
 * Liquid-metal logo, ported from collidingScopes/liquid-logo (MIT, credit to the
 * original author; shader based on XorDev's "Plasma"). The fragment shader is the
 * original's, trimmed to the uniforms we use. Instead of an uploaded image, the
 * TradeMind mark is drawn to a canvas and used as the logo texture.
 */

const VERT = `
attribute vec2 aVertexPosition;
void main() { gl_Position = vec4(aVertexPosition, 0.0, 1.0); }
`

const FRAG = `
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_speed;
uniform float u_iterations;
uniform float u_scale;
uniform float u_dotFactor;
uniform float u_vOffset;
uniform float u_intensityFactor;
uniform float u_expFactor;
uniform vec3 u_colorFactors;
uniform float u_colorShift;
uniform float u_dotMultiplier;
uniform float u_noiseIntensity;
uniform sampler2D u_logoTexture;
uniform float u_logoInteractStrength;
uniform float u_grain;
uniform vec3 u_floor;
uniform vec2 u_pScale;
uniform float u_minAlpha;
uniform vec3 u_tint;

float random(vec2 st) { return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123); }
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float detectEdges(vec2 uv, float threshold) {
  float dx = 1.0 / u_resolution.x;
  float dy = 1.0 / u_resolution.y;
  vec4 center = texture2D(u_logoTexture, uv);
  vec4 left = texture2D(u_logoTexture, uv - vec2(dx, 0.0));
  vec4 right = texture2D(u_logoTexture, uv + vec2(dx, 0.0));
  vec4 top = texture2D(u_logoTexture, uv - vec2(0.0, dy));
  vec4 bottom = texture2D(u_logoTexture, uv + vec2(0.0, dy));
  float diff = length(center - left) + length(center - right) + length(center - top) + length(center - bottom);
  return smoothstep(0.0, threshold, diff);
}

void main() {
  vec2 r = u_resolution;
  vec2 FC = gl_FragCoord.xy;
  float time = u_time * u_speed;
  vec2 uv = FC.xy / r;
  vec2 logoUV = vec2(uv.x, 1.0 - uv.y);
  vec4 logoColor = texture2D(u_logoTexture, logoUV);
  float logoAlpha = logoColor.a;
  if (logoAlpha <= 0.1) { discard; }

  float edge = detectEdges(logoUV, 0.2) * u_logoInteractStrength;
  // u_pScale squeezes wide canvases (the wordmark) back into the square range the pattern was designed for
  vec2 p = (FC.xy * 2.0 - r) / r.y * u_pScale;
  vec2 l = vec2(0.0);
  float dotP = dot(p, p);
  l.x += abs(u_dotFactor - dotP) * u_dotMultiplier;
  float edgeInfluence = edge * 20.0;
  vec2 v = p * (1.0 - l.x) / u_scale;
  v += vec2(sin(edge * 10.0), cos(edge * 8.0)) * edgeInfluence;
  float flowNoise = snoise(vec3(p * 2.0, time * 0.15)) * u_noiseIntensity;
  v += vec2(flowNoise, flowNoise * 0.7);

  vec4 o = vec4(0.0);
  for (float i = 0.0; i < 16.0; i++) {
    if (i >= u_iterations) break;
    float idx = i + 1.0;
    vec2 offset = cos(v.yx * idx + vec2(0.0, idx) + time) / idx + u_vOffset;
    if (edge > 0.1) { offset *= 1.0 + edge * 4.0; }
    v += offset;
    o += (sin(vec4(v.x, v.y, v.y, v.x)) + 1.0) * abs(v.x - v.y) * u_intensityFactor;
  }
  if (u_colorShift > 0.0) { o = o.wxyz * u_colorShift + o * (1.0 - u_colorShift); }

  vec4 expPy = exp(p.y * vec4(u_colorFactors.x, u_colorFactors.y, u_colorFactors.z, 0.0));
  float expLx = exp(-u_expFactor * l.x);
  vec4 ratio = expPy * expLx / o;
  vec4 exp2x = exp(2.0 * ratio);
  o = (exp2x - 1.0) / (exp2x + 1.0);
  o += vec4((random(FC / 1.5 + time * 0.0004) - 0.6) * u_grain);

  float highlight = pow(0.5 + 0.5 * sin(edge * 6.0), 8.0) * edge;
  o.rgb += vec3(0.4, 0.3, 0.5) * highlight;
  o = clamp(o, 0.0, 1.0);

  vec4 finalColor = mix(o, vec4(o.rgb * 0.8 + 0.2, logoAlpha), 0.3);
  finalColor.rgb += pow(edge * 1.2, 4.0) * vec3(0.6, 0.7, 0.8);
  // Keep small text legible: the metal never gets darker than a dim brass
  finalColor.rgb = max(finalColor.rgb * u_tint, u_floor);
  finalColor.a = max(min(finalColor.a + 0.4, 1.0), u_minAlpha) * logoAlpha;
  gl_FragColor = finalColor;
}
`

// The original's "Glow" preset, warmed toward brass
const PARAMS = {
  speed: 0.34,
  iterations: 15,
  scale: 3.11,
  dotFactor: 0.66,
  dotMultiplier: 0.36,
  vOffset: 6.0,
  intensityFactor: 0.12,
  expFactor: 1.8,
  colorFactors: [0.7, 0.35, -0.15],
  colorShift: 0.2,
  noiseIntensity: 0.5,
  logoInteractStrength: 0.66,
  grain: 0.12,
  floor: [0.0, 0.0, 0.0],
  minAlpha: 0,
  tint: [1, 1, 1],
}

// The wordmark is small, so it gets less grain, softer edge distortion and a brightness floor
const LOCKUP_PARAMS = {
  logoInteractStrength: 0.25,
  tint: [1.0, 0.8, 0.5],
  grain: 0.05,
  floor: [0.42, 0.33, 0.19],
  minAlpha: 1,
}

const WORDMARK = 'TradeMind AI'
const FONT = (px) => `600 ${px}px "Hanken Grotesk", ui-sans-serif, system-ui, sans-serif`

/** Candlestick mark in its 24-unit grid (bounding box x 6–18, y 3–20), drawn into a square at (x, y) */
function paintMark(ctx, x, y, size) {
  const s = (size * 0.94) / 17
  ctx.save()
  ctx.setTransform(s, 0, 0, s, x + (size - 12 * s) / 2 - 6 * s, y + (size - 17 * s) / 2 - 3 * s)
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#fff'
  ctx.lineCap = 'round'
  ctx.lineWidth = 1.15
  ctx.beginPath()
  ctx.moveTo(8.5, 6.6)
  ctx.lineTo(8.5, 19.4)
  ctx.moveTo(15.5, 3.6)
  ctx.lineTo(15.5, 16.4)
  ctx.stroke()
  const rr = (rx, ry, w, h, r) => {
    ctx.beginPath()
    if (ctx.roundRect) ctx.roundRect(rx, ry, w, h, r)
    else ctx.rect(rx, ry, w, h)
    ctx.fill()
  }
  rr(6.1, 9.6, 4.8, 6.8, 1.2)
  rr(13.1, 5.6, 4.8, 7.8, 1.2)
  ctx.restore()
}

/** Layout of the lockup in CSS pixels for a given height */
function lockupMetrics(height) {
  const ctx = document.createElement('canvas').getContext('2d')
  const fontPx = height * 0.7
  ctx.font = FONT(fontPx)
  const textWidth = ctx.measureText(WORDMARK).width
  const gap = height * 0.34
  return { fontPx, gap, width: Math.ceil(height + gap + textWidth + height * 0.08) }
}

function paintTexture(variant, w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (variant === 'mark') {
    paintMark(ctx, 0, 0, Math.min(w, h))
    return c
  }
  const { fontPx, gap } = lockupMetrics(h)
  paintMark(ctx, 0, 0, h)
  ctx.fillStyle = '#fff'
  ctx.font = FONT(fontPx)
  ctx.textBaseline = 'middle'
  ctx.fillText(WORDMARK, h + gap, h * 0.53)
  return c
}

function compile(gl, type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh)
    gl.deleteShader(sh)
    throw new Error(log || 'Shader compile failed')
  }
  return sh
}

/** Wait (briefly) for the brand font so the wordmark isn't painted in a fallback face */
async function fontReady(px) {
  if (!document.fonts?.load) return
  try {
    await Promise.race([document.fonts.load(FONT(px), WORDMARK), new Promise((r) => setTimeout(r, 1500))])
  } catch {
    /* fall back to whatever font is available */
  }
}

/**
 * variant="mark": the candlestick mark, `size` px square.
 * variant="lockup": mark + "TradeMind AI", `size` px tall.
 */
export default function LiquidLogo({ variant = 'mark', size = 96, className, label = 'TradeMind AI' }) {
  const canvasRef = useRef(null)
  const [failed, setFailed] = useState(false)
  const [cssWidth, setCssWidth] = useState(variant === 'mark' ? size : null)

  useEffect(() => {
    let cancelled = false
    let cleanup = () => {}

    const start = async () => {
      if (variant === 'lockup') await fontReady(size * 0.7)
      if (cancelled) return
      const canvas = canvasRef.current
      if (!canvas) return
      const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true })
      if (!gl) {
        setFailed(true)
        return
      }

      const P = { ...PARAMS, ...(variant === 'lockup' ? LOCKUP_PARAMS : {}) }
      // Small logos render at up to 3x so the wordmark stays crisp
      const dpr = Math.min(window.devicePixelRatio || 1, variant === 'lockup' ? 3 : 2) * (variant === 'lockup' ? 1.5 : 1)
      const widthCss = variant === 'mark' ? size : lockupMetrics(size).width
      setCssWidth(widthCss)
      canvas.width = Math.round(widthCss * dpr)
      canvas.height = Math.round(size * dpr)

      let raf = 0
      let visible = true
      let program, buffer, texture
      try {
        program = gl.createProgram()
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT))
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG))
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'Link failed')
        gl.useProgram(program)

        buffer = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
        const pos = gl.getAttribLocation(program, 'aVertexPosition')
        gl.enableVertexAttribArray(pos)
        gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0)

        texture = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintTexture(variant, canvas.width, canvas.height))

        const u = (name) => gl.getUniformLocation(program, name)
        gl.uniform2f(u('u_resolution'), canvas.width, canvas.height)
        gl.uniform1f(u('u_speed'), P.speed)
        gl.uniform1f(u('u_iterations'), P.iterations)
        gl.uniform1f(u('u_scale'), P.scale)
        gl.uniform1f(u('u_dotFactor'), P.dotFactor)
        gl.uniform1f(u('u_vOffset'), P.vOffset)
        gl.uniform1f(u('u_intensityFactor'), P.intensityFactor)
        gl.uniform1f(u('u_expFactor'), P.expFactor)
        gl.uniform3f(u('u_colorFactors'), ...P.colorFactors)
        gl.uniform1f(u('u_colorShift'), P.colorShift)
        gl.uniform1f(u('u_dotMultiplier'), P.dotMultiplier)
        gl.uniform1f(u('u_noiseIntensity'), P.noiseIntensity)
        gl.uniform1f(u('u_logoInteractStrength'), P.logoInteractStrength)
        gl.uniform1f(u('u_grain'), P.grain)
        gl.uniform3f(u('u_floor'), ...P.floor)
        gl.uniform1f(u('u_minAlpha'), P.minAlpha)
        gl.uniform3f(u('u_tint'), ...P.tint)
        // Keep the pattern's horizontal range near ±1.6 however wide the canvas is
        const aspect = canvas.width / canvas.height
        gl.uniform2f(u('u_pScale'), aspect > 1.6 ? 1.6 / aspect : 1, 1)
        gl.uniform1i(u('u_logoTexture'), 0)
        const uTime = u('u_time')

        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const t0 = performance.now() - 4000
        const frame = (now) => {
          gl.clearColor(0, 0, 0, 0)
          gl.clear(gl.COLOR_BUFFER_BIT)
          gl.uniform1f(uTime, (now - t0) / 1000)
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
          if (!reduced && visible) raf = requestAnimationFrame(frame)
        }
        raf = requestAnimationFrame(frame)

        // Pause while off screen or hidden (e.g. the desktop sidebar on a phone)
        const io = new IntersectionObserver(([entry]) => {
          const was = visible
          visible = entry.isIntersecting
          if (visible && !was && !reduced) raf = requestAnimationFrame(frame)
        })
        io.observe(canvas)

        cleanup = () => {
          io.disconnect()
          cancelAnimationFrame(raf)
          gl.deleteTexture(texture)
          gl.deleteBuffer(buffer)
          gl.deleteProgram(program)
        }
      } catch (err) {
        console.warn('LiquidLogo disabled:', err)
        cancelAnimationFrame(raf)
        setFailed(true)
      }
    }

    start()
    return () => {
      cancelled = true
      cleanup()
    }
  }, [variant, size])

  if (failed) {
    return variant === 'mark' ? (
      <LogoMark size={size} className={`text-brass ${className || ''}`} />
    ) : (
      <span className={`inline-flex items-center gap-2 ${className || ''}`} style={{ height: size }}>
        <LogoMark size={size} className="text-brass" />
        <span className="font-semibold tracking-tight text-fg" style={{ fontSize: size * 0.7 }}>{WORDMARK}</span>
      </span>
    )
  }

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label}
      className={className}
      style={{ height: size, width: cssWidth ?? size * 6.4, display: 'block' }}
    />
  )
}
