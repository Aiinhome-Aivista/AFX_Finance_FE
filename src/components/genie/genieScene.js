/**
 * Real 3D Genie (three.js). Builds a modelled character from lit, physically-shaded primitives and animates it with a
 * pose system: every frame the pose eases toward the target of the current "act", so transitions are always smooth.
 * Loaded lazily by Genie3D.jsx. Pastel palette, soft image-based lighting + key/rim lights, ground contact shadow.
 */
import { ACTS } from './genieActs'

const REST = {
  raiseR: 0.2, raiseL: 0.15, fwdR: -0.14, fwdL: -0.08, elbR: -0.55, elbL: -0.42,
  lean: 0.02, roll: 0.02, headRoll: 0.03, headPitch: 0.02, headYaw: 0, yawLook: 0, bodyX: 0, hop: 0, scale: 1, lift: 0, spin: 0,
}
const clamp01 = (x) => Math.max(0, Math.min(1, x))
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t) }
const env = (p, a = 0.16) => smooth(p / a) * (1 - smooth((p - (1 - a)) / a))
const TAU = Math.PI * 2
// short wind-up before a turn (a small counter-rotation)
const anticipate = (p) => (p < 0.14 ? Math.sin((p / 0.14) * Math.PI) : 0)
const easeSine = (t) => (1 - Math.cos(Math.PI * clamp01(t))) / 2

// Target pose (deltas on REST) for each act at progress p (0..1). Returns also `spin` (absolute yaw) for turns.
const ACT_POSE = {
  wave: (p, e) => ({ raiseR: 2.05 * e, elbR: -0.5 * e + Math.sin(p * TAU * 3) * 0.55 * e, headRoll: 0.1 * e, roll: -0.03 * e }),
  point: (p, e) => ({ raiseR: 1.15 * e, fwdR: -0.95 * e, elbR: -0.1 * e, yawLook: 0.3 * e, headYaw: 0.15 * e }),
  present: (p, e) => ({ raiseL: 1.1 * e, fwdL: -0.7 * e, elbL: -0.45 * e + Math.sin(p * TAU * 2) * 0.12 * e, yawLook: -0.25 * e, headRoll: -0.06 * e }),
  explain: (p, e) => ({ raiseR: 0.95 * e, fwdR: -0.7 * e, elbR: -0.9 * e + Math.sin(p * TAU * 3) * 0.3 * e, raiseL: 0.14 + 0.35 * e, fwdL: -0.3 * e, elbL: -0.8 * e, headPitch: Math.sin(p * TAU * 3) * 0.06 * e }),
  cheer: (p, e) => ({ raiseR: 2.85 * e, raiseL: 2.55 * e, elbR: -0.3, elbL: -0.45, hop: Math.abs(Math.sin(p * Math.PI * 2)) * 0.3 * e, headPitch: -0.15 * e, headRoll: 0.08 * e, roll: 0.05 * Math.sin(p * TAU * 2) * e }),
  openarms: (p, e) => ({ raiseR: 1.25 * e, raiseL: 1.05 * e, fwdR: -0.3 * e, fwdL: -0.2 * e, elbR: -0.35, elbL: -0.5, headPitch: -0.08 * e, lift: 0.05 * e, roll: -0.04 * e }),
  shrug: (p, e) => ({ raiseR: 0.5 * e, raiseL: 0.5 * e, elbR: -1.35 * e, elbL: -1.35 * e, hop: 0.05 * e * Math.abs(Math.sin(p * TAU * 1.5)), headRoll: 0.12 * e * Math.sin(p * TAU) }),
  flourish: (p, e) => ({ raiseR: (1.5 + 0.9 * Math.sin(p * TAU)) * e, fwdR: -0.5 * e, elbR: -0.3 * e, raiseL: 0.14 + (0.8 + 0.5 * Math.sin(p * TAU + 1.6)) * e, fwdL: -0.3 * e, yawLook: 0.35 * Math.sin(p * TAU) * e, headRoll: 0.1 * Math.sin(p * TAU) * e }),
  bow: (p, e) => ({ lean: 0.5 * e, headPitch: 0.2 * e, fwdR: -0.45 * e, fwdL: -0.45 * e, raiseR: 0.3 * e, raiseL: 0.3 * e, elbR: -0.8 * e, elbL: -0.8 * e }),
  hop: (p, e) => ({ hop: Math.abs(Math.sin(p * Math.PI * 1.5)) * 0.5 * e, scale: 1 - 0.04 * Math.sin(p * Math.PI * 3) * e, raiseR: 0.5 * e, raiseL: 0.5 * e }),
  sway: (p, e) => ({ roll: 0.13 * Math.sin(p * TAU) * e, bodyX: 0.1 * Math.sin(p * TAU) * e, headRoll: -0.08 * Math.sin(p * TAU) * e, raiseR: 0.14 + 0.1 * e, raiseL: 0.14 + 0.1 * e }),
  nod: (p, e) => ({ headPitch: 0.36 * Math.sin(p * TAU * 2) * e }),
  wiggle: (p, e) => ({ roll: 0.15 * Math.sin(p * TAU * 4) * e, headRoll: -0.1 * Math.sin(p * TAU * 4) * e }),
  zoom: (p, e) => ({ scale: 1 + 0.12 * e, lift: 0.04 * e }),
  look: (p, e) => ({ yawLook: 0.7 * Math.sin(p * TAU) * e, headYaw: 0.25 * Math.sin(p * TAU + 0.7) * e }),
  twirl: (p, e) => ({
    spin: TAU * easeSine((p - 0.12) / 0.76) - 0.3 * anticipate(p), lift: 0.12 * e, lean: 0.02 + 0.09 * e, roll: 0.02 - 0.07 * e,
    raiseR: 0.2 + 0.2 * e, raiseL: 0.15 + 0.12 * e, fwdR: -0.14 - 0.28 * e, fwdL: -0.08 - 0.2 * e, elbR: -0.55 - 0.5 * e, elbL: -0.42 - 0.4 * e,
    headRoll: 0.03 + 0.07 * e, headPitch: 0.02 - 0.05 * e,
  }),
  whirl: (p, e) => ({
    spin: TAU * 2 * easeSine((p - 0.1) / 0.8) - 0.3 * anticipate(p), lift: 0.16 * e, lean: 0.02 + 0.1 * e, roll: 0.02 - 0.08 * e,
    raiseR: 0.2 + 0.45 * e, raiseL: 0.15 + 0.22 * e, fwdR: -0.14 - 0.3 * e, fwdL: -0.08 - 0.22 * e, elbR: -0.55 - 0.6 * e, elbL: -0.42 - 0.45 * e,
    headRoll: 0.03 + 0.08 * e, headPitch: 0.02 - 0.06 * e,
  }),
}

export function createGenieScene(THREE, RoomEnvironment, container, size, getState, animated) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(size, size, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping || THREE.NoToneMapping
  renderer.toneMappingExposure = 1.0
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none'
  container.appendChild(canvas)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = envRT.texture
  scene.environmentIntensity = 0.55

  // Lighting: soft sky/ground fill + warm key (upper left front) + cool rim (back right) for a clear silhouette
  scene.add(new THREE.HemisphereLight(0xf5f0ff, 0xb4c3ee, 0.75))
  const key = new THREE.DirectionalLight(0xfff0dc, 2.1); key.position.set(-3, 5, 4); scene.add(key)
  const rim = new THREE.DirectionalLight(0xc9dcff, 1.5); rim.position.set(3.5, 3, -4); scene.add(rim)
  const fill = new THREE.PointLight(0xffd6e6, 0.9, 12); fill.position.set(2.5, 0.8, 4); scene.add(fill)

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50)
  camera.position.set(0, 1.35, 7.2)
  camera.lookAt(0, 1.1, 0)

  const geos = []
  const mats = []
  const G = (g) => { geos.push(g); return g }
  const M = (color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0, ...o }); mats.push(m); return m }
  const mesh = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); parent.add(o); return o }
  const sphere = (r) => G(new THREE.SphereGeometry(r, 32, 24))
  const tailSphere = (r) => G(new THREE.SphereGeometry(r, 20, 14))

  const skin = M(0xb9ecdc, { roughness: 0.55, emissive: 0x6fc9b2, emissiveIntensity: 0.08 })
  const skinDeep = M(0x9fe0cf, { roughness: 0.6 })
  const robe = M(0xb4a5f5, { roughness: 0.5, emissive: 0x7c6ce0, emissiveIntensity: 0.06 })
  const gold = M(0xf8dc92, { roughness: 0.32, metalness: 0.45 })
  const turbanM = M(0xfbe2a0, { roughness: 0.62, side: THREE.DoubleSide })
  const gemM = M(0xff9cbd, { roughness: 0.15, emissive: 0xff7aa6, emissiveIntensity: 0.45 })
  const dark = M(0x3f4f63, { roughness: 0.4 })
  const slate = M(0x66798d, { roughness: 0.8 })
  const white = M(0xffffff, { roughness: 0.2, emissive: 0xffffff, emissiveIntensity: 0.5 })
  const cheekM = M(0xffb3cb, { roughness: 0.9 })
  const mouthIn = M(0x5a4452, { roughness: 0.6 })

  const figure = new THREE.Group()
  scene.add(figure)

  // --- smoke tail: tapering chain of spheres that sways (updated every frame) ---
  const tail = new THREE.Group(); figure.add(tail)
  const TAIL_N = 22
  const tailParts = []
  for (let i = 0; i < TAIL_N; i += 1) {
    const u = i / (TAIL_N - 1)
    const r = 0.05 + 0.4 * Math.pow(1 - u, 1.15)
    tailParts.push({ m: mesh(tailSphere(r), skinDeep, tail), u })
  }

  // --- torso, sash, jewel ---
  const torso = mesh(sphere(0.5), robe, figure, 0, 1.0, 0)
  torso.scale.set(1, 1.2, 0.86)
  const sash = mesh(G(new THREE.TorusGeometry(0.47, 0.05, 16, 48)), gold, figure, 0, 0.8, 0)
  sash.rotation.x = Math.PI / 2; sash.scale.set(1, 0.86, 1)
  const buckle = mesh(sphere(0.07), gemM, figure, 0, 0.8, 0.43); buckle.scale.set(1, 1, 0.6)
  const chest = mesh(G(new THREE.TorusGeometry(0.34, 0.025, 12, 40, Math.PI)), gold, figure, 0, 1.18, 0.3)
  chest.rotation.set(0.25, 0, Math.PI)

  // --- arms (shoulder -> elbow -> hand), skin with gold bracelets ---
  const makeArm = (side) => {
    const shoulder = new THREE.Group(); shoulder.position.set(side * 0.52, 1.4, 0); figure.add(shoulder)
    mesh(sphere(0.13), robe, shoulder)
    const upper = mesh(G(new THREE.CapsuleGeometry(0.09, 0.34, 8, 16)), skin, shoulder, 0, -0.26, 0)
    const elbow = new THREE.Group(); elbow.position.set(0, -0.5, 0); shoulder.add(elbow)
    mesh(sphere(0.085), skin, elbow)
    mesh(G(new THREE.CapsuleGeometry(0.08, 0.28, 8, 16)), skin, elbow, 0, -0.24, 0)
    const hand = mesh(sphere(0.108), skin, elbow, 0, -0.5, 0); hand.scale.set(1, 1.1, 0.8)
    const thumb = mesh(sphere(0.04), skin, elbow, side * 0.07 * -1, -0.48, 0.05)
    const br = mesh(G(new THREE.TorusGeometry(0.088, 0.022, 10, 24)), gold, elbow, 0, -0.38, 0); br.rotation.x = Math.PI / 2
    const br2 = mesh(G(new THREE.TorusGeometry(0.1, 0.02, 10, 24)), gold, shoulder, 0, -0.34, 0); br2.rotation.x = Math.PI / 2
    return { shoulder, elbow, upper, thumb }
  }
  const armR = makeArm(1)
  const armL = makeArm(-1)

  // --- head ---
  const headPivot = new THREE.Group(); headPivot.position.set(0, 1.6, 0); figure.add(headPivot)
  const head = new THREE.Group(); head.position.set(0, 0.34, 0); headPivot.add(head)
  const HR = 0.42
  mesh(sphere(HR), skin, head)
  const surf = (x, y, off = 0) => Math.sqrt(Math.max(HR * HR - x * x - y * y, 0.001)) + off
  // ears + earring
  ;[-1, 1].forEach((s) => {
    const ear = mesh(sphere(0.07), skinDeep, head, s * 0.41, -0.01, 0); ear.scale.set(0.5, 1, 0.8)
    const ring = mesh(G(new THREE.TorusGeometry(0.03, 0.009, 8, 16)), gold, head, s * 0.42, -0.1, 0); ring.rotation.y = Math.PI / 2
  })
  // turban: dome + wraps + top knot + jewel
  const dome = mesh(G(new THREE.SphereGeometry(0.465, 40, 20, 0, TAU, 0, Math.PI * 0.5)), turbanM, head, 0, 0.2, -0.005)
  const wrap1 = mesh(G(new THREE.TorusGeometry(0.46, 0.05, 14, 48)), turbanM, head, 0, 0.2, 0); wrap1.rotation.x = Math.PI / 2
  const wrap2 = mesh(G(new THREE.TorusGeometry(0.4, 0.04, 14, 48)), turbanM, head, 0, 0.31, 0); wrap2.rotation.set(Math.PI / 2 + 0.12, 0, 0.1)
  const wrap3 = mesh(G(new THREE.TorusGeometry(0.3, 0.035, 14, 48)), turbanM, head, 0, 0.4, 0); wrap3.rotation.set(Math.PI / 2 - 0.1, 0, -0.12)
  const knot = mesh(sphere(0.09), turbanM, head, 0, 0.62, 0)
  const knotTip = mesh(G(new THREE.ConeGeometry(0.045, 0.16, 16)), gold, head, 0.04, 0.74, 0); knotTip.rotation.z = -0.5
  const gem = mesh(G(new THREE.OctahedronGeometry(0.062)), gemM, head, 0, 0.22, 0.47); gem.scale.set(0.9, 1.3, 0.55)
  const gemSet = mesh(G(new THREE.TorusGeometry(0.06, 0.012, 8, 20)), gold, head, 0, 0.22, 0.462)
  // face
  const eyeG = sphere(0.056)
  const eyes = []
  ;[-1, 1].forEach((s) => {
    const x = s * 0.15
    const eye = mesh(eyeG, dark, head, x, 0.03, surf(x, 0.03, -0.01)); eye.scale.set(1, 1.35, 0.55)
    mesh(sphere(0.018), white, eye, 0.018, 0.022, 0.04)
    eyes.push(eye)
    const brow = mesh(G(new THREE.CapsuleGeometry(0.011, 0.075, 4, 8)), slate, head, x, 0.125, surf(x, 0.125, 0.0)); brow.rotation.z = Math.PI / 2 + s * 0.12
    const cheek = mesh(sphere(0.05), cheekM, head, s * 0.24, -0.075, surf(s * 0.24, -0.075, -0.02)); cheek.scale.set(1, 0.65, 0.4)
    const stache = mesh(G(new THREE.CapsuleGeometry(0.026, 0.11, 6, 10)), slate, head, s * 0.07, -0.115, surf(s * 0.07, -0.115, 0.015)); stache.rotation.z = Math.PI / 2 - s * 0.3
  })
  const nose = mesh(sphere(0.05), skinDeep, head, 0, -0.04, surf(0, -0.04, 0.025)); nose.scale.set(1, 0.85, 0.85)
  const smile = mesh(G(new THREE.TorusGeometry(0.06, 0.011, 8, 20, Math.PI)), dark, head, 0, -0.135, surf(0, -0.15, 0.005)); smile.rotation.z = Math.PI
  const mouth = mesh(sphere(0.05), mouthIn, head, 0, -0.16, surf(0, -0.16, -0.015)); mouth.scale.set(1, 0.8, 0.45)
  const beard = mesh(sphere(0.05), slate, head, 0, -0.27, surf(0, -0.27, -0.03)); beard.scale.set(0.7, 1.3, 0.55)

  // soft contact shadow on the "floor" (stays readable on light and dark themes)
  const sc = document.createElement('canvas'); sc.width = sc.height = 64
  const sx = sc.getContext('2d')
  const grd = sx.createRadialGradient(32, 32, 2, 32, 32, 32)
  grd.addColorStop(0, 'rgba(60,70,120,0.42)'); grd.addColorStop(1, 'rgba(60,70,120,0)')
  sx.fillStyle = grd; sx.fillRect(0, 0, 64, 64)
  const shadowTex = new THREE.CanvasTexture(sc); shadowTex.colorSpace = THREE.SRGBColorSpace
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  const shadow = new THREE.Mesh(G(new THREE.PlaneGeometry(2.2, 2.2)), shadowMat)
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.58; scene.add(shadow)

  // ---------------------------------------------------------------- animation
  const pose = { ...REST }
  const vel = {}
  Object.keys(REST).forEach((k) => { vel[k] = 0 })
  // [stiffness, damping] per channel: arms/head are softer and lag the body (overlapping action)
  const SPRING = {
    body: [85, 12], raiseR: [62, 10], raiseL: [58, 10], fwdR: [60, 10], fwdL: [56, 10], elbR: [48, 9], elbL: [46, 9],
    headRoll: [50, 9], headPitch: [50, 9], headYaw: [50, 9], hop: [170, 19], scale: [150, 19], spin: [40, 9.5],
  }
  let actName = ''
  let actStart = -1
  let nextBlink = 2
  let blinkT = -1
  let raf = 0
  let last = performance.now()
  const t0 = last

  const frame = (now) => {
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.05)); last = now
    const t = (now - t0) / 1000
    const st = getState()
    if (st.act && st.act.start !== actStart) { actStart = st.act.start; actName = st.act.name }
    if (!st.act || !st.act.name) actName = ''

    // target pose for the current act
    const target = { ...REST }
    let spinTarget = 0
    if (actName && ACTS[actName]) {
      const p = clamp01((now - actStart) / ACTS[actName])
      const e = env(p)
      const d = ACT_POSE[actName](p, e)
      Object.keys(d).forEach((k) => { target[k] = d[k]; if (k === 'spin') spinTarget = 1 })
      if (p >= 1) actName = ''
    }
    // springs (slightly under-damped) give follow-through and gentle overshoot -> organic, never mechanical
    const spinning = spinTarget !== 0 || Math.abs(pose.spin) > 0.01
    if (!spinTarget) pose.spin -= TAU * Math.round(pose.spin / TAU) // wrap so a finished turn settles instead of unwinding
    for (let sub = 0; sub < 2; sub += 1) {
      const h = dt / 2
      Object.keys(REST).forEach((key) => {
        const [stiff, damp] = SPRING[key] || SPRING.body
        vel[key] += ((target[key] - pose[key]) * stiff - vel[key] * damp) * h
        pose[key] += vel[key] * h
      })
    }

    const talk = st.mood === 'talk'
    const happy = st.mood === 'happy'
    // organic idle layers (always on, different rates & phases per limb so nothing moves in unison)
    const sway = Math.sin(t * 0.9) * 0.03 + Math.sin(t * 1.7 + 1) * 0.012
    const bob = Math.sin(t * 1.9) * 0.06 + Math.sin(t * 0.7) * 0.02 + (talk ? Math.sin(t * 5) * 0.012 : 0)

    figure.position.set(pose.bodyX + Math.sin(t * 0.5) * 0.04, bob + pose.hop + pose.lift, 0)
    figure.rotation.set(pose.lean + Math.sin(t * 1.1) * 0.015, pose.spin + pose.yawLook + Math.sin(t * 0.6) * 0.07, pose.roll + sway)
    figure.scale.setScalar(pose.scale)
    torso.scale.set(1 + Math.sin(t * 2.2) * 0.01, 1.2 * (1 + Math.sin(t * 2.2) * 0.012), 0.86)

    // tail trails behind the motion and swirls faster while turning
    const trail = Math.max(-0.35, Math.min(0.35, -vel.spin * 0.04))
    const swirl = spinning ? 2.6 : 1
    tailParts.forEach(({ m, u }) => {
      m.position.set(
        Math.sin(t * 2 * swirl + u * 3.2) * 0.14 * u + trail * u * u + sway * 2 * u,
        0.62 - u * 0.97,
        Math.cos(t * 1.7 * swirl + u * 2.6) * 0.07 * u + Math.abs(trail) * 0.4 * u,
      )
    })

    // shoulders breathe and lift with the arms; arms drift slightly out of phase (never perfectly still or symmetric)
    armR.shoulder.position.y = 1.4 + Math.sin(t * 2.2) * 0.012 + Math.max(0, pose.raiseR - 0.3) * 0.02
    armL.shoulder.position.y = 1.4 + Math.sin(t * 2.2 + 0.8) * 0.012 + Math.max(0, pose.raiseL - 0.3) * 0.02
    armR.shoulder.rotation.set(pose.fwdR + Math.sin(t * 1.1) * 0.05, Math.sin(t * 0.7) * 0.03, pose.raiseR + Math.sin(t * 0.8 + 0.5) * 0.03)
    armL.shoulder.rotation.set(pose.fwdL + Math.sin(t * 1.3 + 2) * 0.05, Math.sin(t * 0.9 + 1) * 0.03, -(pose.raiseL + Math.sin(t * 0.7 + 2.2) * 0.03))
    armR.elbow.rotation.x = pose.elbR + Math.sin(t * 1.3 + 0.4) * 0.07
    armL.elbow.rotation.x = pose.elbL + Math.sin(t * 1.5 + 2.4) * 0.07

    // head follows the body a beat late (looks around a little on its own)
    headPivot.rotation.set(
      pose.headPitch + Math.sin(t * 0.9) * 0.03,
      pose.headYaw + Math.sin(t * 0.6 - 0.8) * 0.09 - pose.yawLook * 0.35,
      pose.headRoll + Math.sin(t * 0.8) * 0.03 - sway * 0.8,
    )

    // blink / mood
    nextBlink -= dt
    if (nextBlink <= 0 && blinkT < 0) { blinkT = 0; nextBlink = 2.5 + Math.random() * 3 }
    let blink = 1
    if (blinkT >= 0) { blinkT += dt; blink = 1 - Math.sin(Math.min(blinkT / 0.14, 1) * Math.PI) * 0.9; if (blinkT > 0.14) blinkT = -1 }
    eyes.forEach((e) => { e.scale.y = (happy ? 0.45 : 1.35) * (happy ? 1 : blink) })
    smile.visible = !talk
    mouth.visible = talk
    if (talk) mouth.scale.y = 0.35 + Math.abs(Math.sin(t * 13)) * 0.75

    // shadow follows height / spin
    const lift = Math.max(0, bob + pose.hop + pose.lift)
    shadow.scale.setScalar(1 - Math.min(lift, 0.8) * 0.45)
    shadowMat.opacity = 1 - Math.min(lift, 0.8) * 0.5

    renderer.render(scene, camera)
    if (animated) raf = requestAnimationFrame(frame)
  }
  if (animated) raf = requestAnimationFrame(frame)
  else frame(performance.now() + 16)

  return () => {
    cancelAnimationFrame(raf)
    geos.forEach((g) => g.dispose())
    mats.forEach((m) => m.dispose())
    shadowTex.dispose(); shadowMat.dispose()
    envRT.dispose(); pmrem.dispose()
    renderer.dispose()
    renderer.forceContextLoss?.()
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas)
  }
}
