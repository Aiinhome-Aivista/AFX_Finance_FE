/**
 * GenieAvatar — original animated genie character for the Genie assistant.
 *
 * [GENIE | Created 2026-12-08 17:50 IST (+05:30)]
 *
 * Pure inline SVG + CSS keyframes (see index.css, "genie-*"), so it is crisp at any size and needs no assets.
 * Moods:
 *   idle  — gentle float, blinking, swaying smoke tail, twinkling sparkles
 *   talk  — waves and "speaks" (used when Genie has a reaction, a pointer or a new step for the user)
 *   happy — smiling eyes (used while the panel is open)
 * Variety: every few seconds the Genie performs a different "act" — one-hand gestures (wave, point, present, explain),
 * two-hand poses (cheer, open arms, shrug, flourish, bow), body moves (hop, sway, nod, wiggle, zoom, look-around) and
 * 3D standing spins (twirl/whirl with perspective) — drawn from a shuffled bag so it never repeats back-to-back.
 * Arms rest down in between. Pastel colours; the back of the head shows while it is turned away. Colours are soft pastels.
 * Animations are disabled automatically for users who prefer reduced motion.
 */
import { useEffect, useId, useRef, useState } from 'react'
import Genie3D from './Genie3D'
import { useGenieAct } from './genieActs'

// Real 3D needs WebGL; skip in non-browser / test environments (the SVG character is the fallback).
const can3D = () =>
  typeof window !== 'undefined' && typeof navigator !== 'undefined' && !/jsdom/i.test(navigator.userAgent) && !!window.WebGLRenderingContext

export default function GenieAvatar({ size = 56, mood = 'idle', animated = true, className = '' }) {
  const uid = useId().replace(/:/g, '')
  const act = useGenieAct(animated, mood)
  const actRef = useRef({ name: '', start: -1 })
  useEffect(() => { actRef.current = { name: act, start: performance.now() } }, [act])
  const [mode, setMode] = useState(can3D() ? 'loading' : 'svg') // loading | 3d | svg
  const g = (n) => `${n}-${uid}`
  const anim = animated ? 'genie-anim' : ''
  return (
    <span className={`genie-avatar-wrap ${className}`} style={{ position: 'relative', display: 'inline-block', width: size, height: size, lineHeight: 0 }}>
    {mode !== 'svg' && (
      <Genie3D size={size} mood={mood} actRef={actRef} animated={animated} onReady={() => setMode('3d')} onFail={() => setMode('svg')} />
    )}
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={`genie-avatar ${anim} genie-mood-${mood} ${act ? `genie-act-${act}` : ''}`}
      role="img"
      aria-hidden="true"
      style={mode === '3d' ? { display: 'none' } : undefined}
    >
      <defs>
        <linearGradient id={g('skin')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9f4e8" />
          <stop offset="1" stopColor="#9fe0cf" />
        </linearGradient>
        <linearGradient id={g('robe')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c4b5fd" />
          <stop offset="1" stopColor="#a5b4fc" />
        </linearGradient>
        <linearGradient id={g('tail')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9fe0cf" />
          <stop offset="1" stopColor="#9fe0cf" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={g('turban')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde9ad" />
          <stop offset="1" stopColor="#f7d08e" />
        </linearGradient>
        <radialGradient id={g('glow')} cx="0.5" cy="0.55" r="0.5">
          <stop offset="0" stopColor="#c4b5fd" stopOpacity="0.4" />
          <stop offset="1" stopColor="#c4b5fd" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* soft magic glow behind the character */}
      <circle cx="32" cy="32" r="30" fill={`url(#${g('glow')})`} className="genie-glow" />

      {/* soft ground shadow (gives depth, shrinks while the Genie lifts / spins) */}
      <ellipse className="genie-ground" cx="32" cy="58.6" rx="13" ry="2.2" fill="#9fb0d0" opacity="0.28" />

      <g className="genie-act">
      <g className="genie-float">
        {/* smoke tail */}
        <path
          className="genie-tail"
          d="M25 42 C 20 50, 26 57, 33 57 C 40 57, 43 52, 39 49 C 36 52, 31 52, 30 48 C 29 45, 31 43, 34 42 Z"
          fill={`url(#${g('tail')})`}
        />

        {/* torso / robe */}
        <path d="M21 44 C 21 35, 26 31, 32 31 C 38 31, 43 35, 43 44 C 39 46.5, 25 46.5, 21 44 Z" fill={`url(#${g('robe')})`} />
        <path d="M32 31.5 L 32 45.8" stroke="#fde9ad" strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />

        {/* left arm (rests down; raises for gestures) */}
        <g className="genie-arm-l">
          <path d="M22 36 C 17 37, 15 40, 16.5 42.5" stroke={`url(#${g('skin')})`} strokeWidth="3.6" strokeLinecap="round" fill="none" />
          <circle cx="16.6" cy="43.6" r="2.2" fill="#c9f4e8" />
          <rect x="14.4" y="40.2" width="4.2" height="1.8" rx="0.9" fill="#fde9ad" transform="rotate(20 16.5 41.1)" />
        </g>
        {/* right arm (rests down; raises for gestures) */}
        <g className="genie-arm">
          <path d="M42 36 C 47 37, 49 40, 47.5 42.5" stroke={`url(#${g('skin')})`} strokeWidth="3.6" strokeLinecap="round" fill="none" />
          <circle cx="47.4" cy="43.6" r="2.2" fill="#c9f4e8" />
          <rect x="45.4" y="40.2" width="4.2" height="1.8" rx="0.9" fill="#fde9ad" transform="rotate(-20 47.5 41.1)" />
        </g>

        {/* head */}
        <g className="genie-head">
          {/* ears + earring */}
          <ellipse cx="21.2" cy="22.5" rx="2" ry="3" fill="#9fe0cf" />
          <ellipse cx="42.8" cy="22.5" rx="2" ry="3" fill="#9fe0cf" />
          <circle cx="21" cy="26.6" r="1.3" fill="none" stroke="#fde9ad" strokeWidth="0.9" />

          <circle cx="32" cy="22.5" r="10.6" fill={`url(#${g('skin')})`} />

          {/* turban */}
          <path d="M20.6 18.5 C 20.6 9.5, 26 6, 32 6 C 38 6, 43.4 9.5, 43.4 18.5 C 39 15.8, 25 15.8, 20.6 18.5 Z" fill={`url(#${g('turban')})`} />
          <path d="M22.5 13.5 C 27 11.5, 37 11.5, 41.5 13.5" stroke="#e9bd7e" strokeWidth="1" fill="none" opacity="0.7" />
          <path d="M24.5 9.6 C 28 8.4, 36 8.4, 39.5 9.6" stroke="#e9bd7e" strokeWidth="0.9" fill="none" opacity="0.6" />
          <path d="M32 6 C 31 3.5, 33.5 2, 35 3.2" stroke="#f7d08e" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          <g className="genie-face">
          {/* jewel */}
          <path d="M32 11.2 L 34.4 13.8 L 32 16.4 L 29.6 13.8 Z" fill="#ffb8cf" className="genie-gem" />
          <path d="M31.2 12.6 L 32 11.8" stroke="#ffffff" strokeWidth="0.7" strokeLinecap="round" opacity="0.9" />

          {/* eyebrows */}
          <path d="M26.2 19.2 Q 28 18 29.8 19.2" stroke="#5b6f82" strokeWidth="1" strokeLinecap="round" fill="none" />
          <path d="M34.2 19.2 Q 36 18 37.8 19.2" stroke="#5b6f82" strokeWidth="1" strokeLinecap="round" fill="none" />

          {/* eyes: open (blinking) + happy arcs */}
          <g className="genie-eyes-open">
            <ellipse className="genie-eye" cx="28" cy="22.3" rx="1.7" ry="2.3" fill="#3f4f63" />
            <ellipse className="genie-eye" cx="36" cy="22.3" rx="1.7" ry="2.3" fill="#3f4f63" />
            <circle cx="28.6" cy="21.4" r="0.6" fill="#ffffff" />
            <circle cx="36.6" cy="21.4" r="0.6" fill="#ffffff" />
          </g>
          <g className="genie-eyes-happy">
            <path d="M26.2 22.8 Q 28 20.6 29.8 22.8" stroke="#3f4f63" strokeWidth="1.4" strokeLinecap="round" fill="none" />
            <path d="M34.2 22.8 Q 36 20.6 37.8 22.8" stroke="#3f4f63" strokeWidth="1.4" strokeLinecap="round" fill="none" />
          </g>

          {/* cheeks */}
          <ellipse cx="25.2" cy="26" rx="1.8" ry="1.1" fill="#ffc6d8" opacity="0.55" />
          <ellipse cx="38.8" cy="26" rx="1.8" ry="1.1" fill="#ffc6d8" opacity="0.55" />

          {/* moustache + mouth */}
          <path d="M32 26.4 C 30 25.4, 27.6 25.8, 26.6 27.4 C 28.6 27, 30.4 27.4, 32 27.2 C 33.6 27.4, 35.4 27, 37.4 27.4 C 36.4 25.8, 34 25.4, 32 26.4 Z" fill="#5b6f82" />
          <path className="genie-smile" d="M29.4 28.6 Q 32 30.9 34.6 28.6" stroke="#3f4f63" strokeWidth="1.2" strokeLinecap="round" fill="none" />
          <ellipse className="genie-mouth" cx="32" cy="29.4" rx="1.7" ry="1.3" fill="#3f4f63" />
          {/* little beard */}
          <path d="M30.6 31.8 Q 32 35.4 33.4 31.8 Z" fill="#5b6f82" />
          </g>
        </g>
      </g>
      </g>

      {/* sparkles */}
      <path className="genie-sparkle genie-sparkle-1" d="M10 14 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2 Z" fill="#fde9ad" />
      <path className="genie-sparkle genie-sparkle-2" d="M54 10 l0.9 2.2 2.2 0.9 -2.2 0.9 -0.9 2.2 -0.9 -2.2 -2.2 -0.9 2.2 -0.9 Z" fill="#cfdcff" />
      <path className="genie-sparkle genie-sparkle-3" d="M53 46 l1 2.4 2.4 1 -2.4 1 -1 2.4 -1 -2.4 -2.4 -1 2.4 -1 Z" fill="#ffc6d8" />
    </svg>
    </span>
  )
}
