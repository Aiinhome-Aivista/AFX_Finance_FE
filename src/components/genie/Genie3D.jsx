/**
 * Genie3D — mounts the real 3D Genie (three.js, loaded lazily so it never bloats the main bundle).
 * Calls onReady() once rendering, or onFail() if WebGL / three.js is unavailable (the SVG Genie then stays visible).
 */
import { useEffect, useRef } from 'react'

export default function Genie3D({ size, mood, actRef, animated, onReady, onFail }) {
  const mountRef = useRef(null)
  const moodRef = useRef(mood)
  moodRef.current = mood

  useEffect(() => {
    let disposed = false
    let cleanup = () => {}
    ;(async () => {
      try {
        const THREE = await import('three')
        const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js')
        const { createGenieScene } = await import('./genieScene')
        if (disposed || !mountRef.current) return
        cleanup = createGenieScene(THREE, RoomEnvironment, mountRef.current, size, () => ({ mood: moodRef.current, act: actRef.current }), animated)
        onReady?.()
      } catch (e) {
        if (!disposed) onFail?.()
      }
    })()
    return () => { disposed = true; cleanup() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, animated])

  return <span ref={mountRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
}
