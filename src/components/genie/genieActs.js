/**
 * Shared "act" sequencing for the Genie (used by the 3D character and the SVG fallback).
 * Every few seconds the Genie performs one gesture / move, drawn from a shuffled bag so none repeats back-to-back;
 * between acts it rests (hands down, gentle float). Livelier while talking. Off for reduced-motion users.
 */
import { useEffect, useState } from 'react'

// duration of each act in ms
export const ACTS = {
  wave: 2200, point: 2000, present: 2000, explain: 2300, // one-hand gestures
  cheer: 1900, openarms: 2100, shrug: 1600, flourish: 2300, bow: 1900, // two-hand gestures / poses
  hop: 1500, sway: 1800, nod: 1600, wiggle: 1200, zoom: 1600, look: 2400, // body moves (hands stay down)
  twirl: 2300, whirl: 3300, // standing spins
}
export const ACT_NAMES = Object.keys(ACTS)

export const shuffled = (last) => {
  const bag = [...ACT_NAMES].sort(() => Math.random() - 0.5)
  if (bag[0] === last) bag.push(bag.shift())
  return bag
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Returns the name of the act currently playing ('' while resting). */
export function useGenieAct(animated, mood) {
  const [act, setAct] = useState('')
  useEffect(() => {
    if (!animated) { setAct(''); return undefined }
    if (prefersReducedMotion()) return undefined
    let bag = []
    let last = ''
    let t1, t2
    const gap = () => (mood === 'talk' ? 1200 + Math.random() * 1800 : 3500 + Math.random() * 4500)
    const run = () => {
      if (!bag.length) bag = shuffled(last)
      last = bag.shift()
      setAct(last)
      t1 = setTimeout(() => setAct(''), ACTS[last])
      t2 = setTimeout(run, ACTS[last] + gap())
    }
    t2 = setTimeout(run, mood === 'talk' ? 400 : 2000)
    return () => { clearTimeout(t1); clearTimeout(t2); setAct('') }
  }, [animated, mood])
  return act
}
