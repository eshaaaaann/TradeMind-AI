import { useEffect, useId, useRef, useState } from 'react'
import { cx } from './ui'

/*
 * Liquid glass surface, adapted from dashersw/liquid-glass-js (MIT).
 *
 * The original renders a WebGL pass over an html2canvas snapshot of the page,
 * which goes stale in a live React app and cannot see WebGL canvases. This keeps
 * its optical model — tint, blur, a bright rim and refraction concentrated at the
 * edges — but computes it as an SVG displacement map from the element's rounded-
 * rectangle distance field and applies it with backdrop-filter. Chromium gets the
 * refraction; other browsers get the tinted blur and rim from .liquid-glass.
 */

const isChromium = () =>
  typeof navigator !== 'undefined' &&
  !!navigator.userAgentData?.brands?.some((b) => /Chromium|Google Chrome|Microsoft Edge/.test(b.brand))

function displacementMap(w, h, radius, band) {
  // Built at half resolution; the SVG stretches it to the element size
  const k = 0.5
  const W = Math.max(2, Math.round(w * k))
  const H = Math.max(2, Math.round(h * k))
  const r = Math.min(radius, w / 2, h / 2)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(W, H)
  const hx = w / 2 - r
  const hy = h / 2 - r

  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const px = (i + 0.5) / k - w / 2
      const py = (j + 0.5) / k - h / 2
      const qx = Math.abs(px) - hx
      const qy = Math.abs(py) - hy
      const ox = Math.max(qx, 0)
      const oy = Math.max(qy, 0)
      const dist = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r // < 0 inside
      let nx = 0
      let ny = 0
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy) || 1
        nx = (qx / len) * Math.sign(px)
        ny = (qy / len) * Math.sign(py)
      } else if (qx > qy) {
        nx = Math.sign(px)
      } else {
        ny = Math.sign(py)
      }
      const depth = Math.min(1, Math.max(0, -dist) / band)
      const m = (1 - depth) ** 2 // strongest right at the rim, fading inward
      const o = (j * W + i) * 4
      img.data[o] = Math.round(128 - nx * m * 127)
      img.data[o + 1] = Math.round(128 - ny * m * 127)
      img.data[o + 2] = 128
      img.data[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL()
}

export default function LiquidGlass({ as: Tag = 'div', radius = 14, tint = 0.32, strength = 36, className, style, children, ...rest }) {
  const ref = useRef(null)
  const rawId = useId()
  const filterId = `lg${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const [map, setMap] = useState(null)

  useEffect(() => {
    if (!isChromium() || !ref.current) return
    let last = ''
    const ro = new ResizeObserver(() => {
      const el = ref.current
      if (!el) return
      const W = el.offsetWidth
      const H = el.offsetHeight
      const key = `${W}x${H}`
      if (!W || !H || key === last) return
      last = key
      const band = Math.max(12, Math.min(28, Math.min(W, H) * 0.18))
      setMap({ w: W, h: H, href: displacementMap(W, H, radius, band) })
    })
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [radius])

  const glassStyle = { borderRadius: radius, '--glass-tint': tint, ...style }
  if (map) {
    glassStyle.backdropFilter = `url(#${filterId})`
    glassStyle.WebkitBackdropFilter = `url(#${filterId})`
  }

  return (
    <Tag ref={ref} className={cx('liquid-glass', className)} style={glassStyle} {...rest}>
      {map && (
        <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
          <filter id={filterId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="blur" />
            <feImage href={map.href} x="0" y="0" width={map.w} height={map.h} preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="blur" in2="map" scale={strength} xChannelSelector="R" yChannelSelector="G" result="refracted" />
            <feColorMatrix in="refracted" type="saturate" values="1.5" />
          </filter>
        </svg>
      )}
      {children}
    </Tag>
  )
}
