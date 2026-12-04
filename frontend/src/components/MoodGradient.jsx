import { useEffect, useState } from 'react'
import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react'

/*
 * Animated gradient from ruucm/shadergradient. Its colours are driven by a
 * sentiment score: bearish leans coral, neutral stays graphite, bullish leans
 * green, with a constant brass highlight. Loaded lazily (three.js is large).
 */

const PALETTES = {
  bear: ['#B5454E', '#1B1013', '#C99543'],
  neutral: ['#4E5868', '#121418', '#C99A48'],
  bull: ['#2E9B78', '#0D1C19', '#D6A54A'],
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mix(a, b, t) {
  const A = hexToRgb(a)
  const B = hexToRgb(b)
  return (
    '#' +
    A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')
  )
}

export function paletteFor(score = 0) {
  const s = Math.max(-1, Math.min(1, Number(score) || 0))
  // Most scores sit within ±0.5, so reach the full palette at |0.5|
  const t = Math.min(1, Math.abs(s) / 0.5)
  const target = s >= 0 ? PALETTES.bull : PALETTES.bear
  return PALETTES.neutral.map((c, i) => mix(c, target[i], t))
}

export default function MoodGradient({ score = 0, className, variant = 'panel' }) {
  const [color1, color2, color3] = paletteFor(score)
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(mq.matches)
    const onChange = (e) => setReduced(e.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  const isScene = variant === 'scene'

  return (
    <ShaderGradientCanvas
      className={className}
      style={{ position: 'absolute', inset: 0 }}
      pixelDensity={isScene ? 1 : 1.25}
      fov={45}
      pointerEvents="none"
      lazyLoad={false}
    >
      <ShaderGradient
        control="props"
        type="waterPlane"
        animate={reduced ? 'off' : 'on'}
        uTime={2.4}
        uSpeed={isScene ? 0.08 : 0.12}
        uStrength={isScene ? 1.6 : 2.2}
        uDensity={isScene ? 1.1 : 1.4}
        uFrequency={5.5}
        uAmplitude={0}
        positionX={0}
        positionY={0.2}
        positionZ={0}
        rotationX={50}
        rotationY={0}
        rotationZ={-60}
        color1={color1}
        color2={color2}
        color3={color3}
        reflection={0.1}
        brightness={isScene ? 0.9 : 1.1}
        cAzimuthAngle={180}
        cPolarAngle={80}
        cDistance={isScene ? 3.2 : 2.8}
        cameraZoom={1}
        lightType="3d"
        envPreset="city"
        grain="off"
        wireframe={false}
        enableTransition={false}
      />
    </ShaderGradientCanvas>
  )
}
