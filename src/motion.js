import { expressionFilter } from './expression.js'
import { Euler, Matrix4, Quaternion, Vector3 } from 'three'

const aspect = 16 / 9
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
const distance = (a, b) => Math.hypot(aspect * (a.x - b.x), a.y - b.y, aspect * (a.z - b.z))

// Reduce a face to motion controls before crossing the worker boundary.
export function measureFace(points, matrix) {
  if (!points || !matrix || !matrix.every(Number.isFinite)) return null
  const d = (a, b) => distance(points[a], points[b])
  const radius = Math.max(d(234, 454) * 0.665, d(10, 152) * 0.598)
  const x = (points[234].x + points[454].x) / 2
  const y = (points[10].y + points[152].y) / 2 - 0.13 * radius
  if (!(radius > 0.025 && radius < 1 && x >= 0 && x <= 1 && y >= -0.1 && y <= 1)) return null
  const rotation = new Quaternion()
    .setFromRotationMatrix(new Matrix4().fromArray(matrix))
    .normalize()
  const lid = (a, b, c, e) => clamp((d(a, b) / Math.max(0.001, d(c, e)) - 0.055) / 0.28)
  const iris = (a, b, c) =>
    clamp(
      (((points[c].x - (points[a].x + points[b].x) / 2) * aspect) / Math.max(0.001, d(a, b))) * 4,
      -1,
      1,
    )
  const mouth = Math.max(0.001, d(61, 291))
  const expression = [
    lid(159, 145, 33, 133),
    lid(386, 374, 362, 263),
    clamp((d(13, 14) / mouth) * 1.65),
    clamp((mouth / radius - 0.32) * 4, -1, 1),
    (iris(33, 133, 468) + iris(362, 263, 473)) / 2,
  ]
  if (!expression.every(Number.isFinite)) return null
  return { x, y, radius, rotation: rotation.toArray(), expression }
}

// Connected hair + face components survive profile and back views. Discard the
// image and per-pixel masks here. Only coarse bounds and confidence leave the worker.
export function measureHeads(width, height, hair, face, clothing) {
  const n = width * height,
    open = new Uint8Array(n),
    queue = new Int32Array(n)
  let shirt = 0,
    center = 0
  for (let i = 0; i < n; i++) {
    open[i] = hair[i] + face[i] > 0.52 ? 1 : 0
    if (clothing[i] > 0.65) {
      shirt++
      center += i % width
    }
  }
  const heads = []
  for (let i = 0; i < n; i++) {
    if (!open[i]) continue
    let count = 1,
      left = width,
      right = 0,
      top = height,
      bottom = 0,
      visible = 0
    queue[0] = i
    open[i] = 0
    function visit(j) {
      if (open[j]) {
        open[j] = 0
        queue[count++] = j
      }
    }
    for (let j = 0; j < count; j++) {
      const k = queue[j],
        x = k % width,
        y = Math.floor(k / width)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      visible += face[k]
      if (x) visit(k - 1)
      if (x < width - 1) visit(k + 1)
      visit(k - width)
      visit(k + width)
    }
    if (count < n * 0.002 || right - left < 5 || bottom - top < 6) continue
    const h = (bottom - top + 1) / height,
      w = ((right - left + 1) / width) * aspect
    heads.push({
      x: (left + right + 1) / 2 / width,
      y: (top + 0.54 * (bottom - top + 1)) / height,
      radius: Math.max(0.5 * h, 0.53 * w),
      visible: visible / count,
      area: count,
    })
  }
  return {
    heads: heads.sort((a, b) => b.area - a.area).slice(0, 5),
    torso: shirt > n * 0.01 ? center / shirt / width : null,
  }
}

export function motion() {
  const center = new Vector3(0.5, 0.525, 0.292),
    rotation = new Quaternion()
  const expression = [1, 1, 0, 0, 0]
  const blend = expressionFilter()
  let rear = 0,
    previousTurn = 0,
    velocity = 0
  let seen = false,
    last = 0,
    lost = null,
    lastFace = -Infinity,
    outline = null,
    torso = 0.5
  let direction = 1,
    turn = 0,
    tilt = 0,
    bank = 0
  function body(data, time) {
    let candidate,
      score = Infinity
    for (const h of data.heads) {
      const delta = Math.hypot((h.x - center.x) * aspect, h.y - center.y)
      if (
        seen &&
        (delta > Math.max(0.38, center.z * 2) ||
          h.radius > center.z * 2.2 ||
          h.radius < center.z * 0.35)
      )
        continue
      const cost = seen ? delta + Math.abs(h.radius - center.z) * 0.65 : -h.area
      if (cost < score) {
        candidate = h
        score = cost
      }
    }
    outline = candidate ? { ...candidate, time } : null
    if (data.torso != null) torso += 0.3 * (data.torso - torso)
  }
  let coarse = null
  // Ear-to-nose direction supplies a second view of yaw when the face is too
  // small or oblique. Never use this estimate to move the body.
  function profile({ world: w, screen: p, time }) {
    if (![0, 7, 8].every((i) => w?.[i] && p?.[i]?.visibility > 0.55)) return
    const x = w[0].x - (w[7].x + w[8].x) * 0.5
    const z = (w[7].z + w[8].z) * 0.5 - w[0].z
    if (Math.hypot(x, z) > 0.035) coarse = { yaw: Math.atan2(x, z), time }
  }
  function update(face, time) {
    const dt = clamp(time - last, 1, 100)
    const step = Math.min(dt, 50)
    last = time
    const head = outline && time - outline.time < 650 ? outline : null
    if (face) {
      blend.update(face.shapes, dt)
      const target = new Quaternion().fromArray(face.rotation)
      const goal = new Vector3(face.x, face.y, face.radius)
      const k = !seen
        ? 1
        : 1 -
          Math.exp(
            -dt *
              (0.032 +
                Math.min(0.15, center.distanceTo(goal) * 3 + rotation.angleTo(target) * 0.34)),
          )
      center.lerp(goal, k)
      // Limit the re-entry speed when reacquiring a face from a rear view.
      const distance = rotation.angleTo(target)
      const speedLimit = (step * 0.0075) / Math.max(distance, 0.0001)
      rotation.slerp(target, !seen ? 1 : Math.min(k, 1 - Math.exp(-dt * 0.023), speedLimit))
      const angles = new Euler().setFromQuaternion(target, 'YXZ')
      previousTurn = turn
      turn = angles.y
      velocity =
        lost === null && seen
          ? 0.65 * velocity + 0.35 * clamp((turn - previousTurn) / dt, -0.005, 0.005)
          : 0
      rear = 0
      tilt = angles.x
      bank = angles.z
      if (Math.abs(turn) > 0.12) direction = Math.sign(turn)
      expression.forEach(
        (value, i) => (expression[i] += (face.expression[i] - value) * (1 - Math.exp(-dt * 0.065))),
      )
      seen = true
      lastFace = time
      lost = null
      return
    }
    if (lost === null) lost = time
    const secondary = coarse && time - coarse.time < 450 ? coarse : null
    if (secondary && !seen) seen = true
    if (head) {
      const goal = new Vector3(head.x, head.y, head.radius)
      // Hair volume is a noisy size estimate. Keep the calibrated scale on short losses.
      if (time - lastFace < 900) goal.z = center.z
      center.lerp(goal, seen ? 1 - Math.exp(-dt * 0.012) : 1)
      seen = true
    }
    if (!seen) return
    // Ease from measured angular velocity toward a profile. A rear view
    // needs sustained evidence, so a single low-confidence mask cannot flip yaw.
    const lookingUp = Math.abs(tilt) > 0.42 && Math.abs(tilt) > Math.abs(turn)
    const elapsed = time - lost
    const evidence = head ? clamp((0.32 - head.visible) / 0.24) : rear
    rear += (evidence - rear) * (1 - Math.exp(-step / (evidence > rear ? 190 : 320)))
    const phase = clamp((elapsed - 30) / 660)
    const ease = phase * phase * (3 - 2 * phase)
    const projected = turn + velocity * 130 * (1 - Math.exp(-elapsed / 130))
    const side = secondary ? secondary.yaw : Math.abs(turn) > 0.48 ? direction * 1.6 : turn
    if (secondary && Math.abs(side) > 0.35 && Math.abs(side) < 2.8) direction = Math.sign(side)
    const destination = side + (direction * 3.05 - side) * rear
    const yaw = lookingUp ? turn : projected + (destination - projected) * ease
    const pitch = lookingUp
      ? tilt + ease * (Math.sign(tilt) * 1.43 - tilt)
      : tilt * (1 - rear * ease)
    if (head || secondary || elapsed < 650) {
      const target = new Quaternion().setFromEuler(new Euler(pitch, yaw, bank * (1 - ease), 'YXZ'))
      rotation.slerp(
        target,
        Math.min(
          1 - Math.exp(-step * 0.018),
          (step * 0.0045) / Math.max(0.0001, rotation.angleTo(target)),
        ),
      )
    }
  }
  return {
    center,
    blend,
    rotation,
    expression,
    body,
    profile,
    update,
    get torso() {
      return torso
    },
    get seen() {
      return seen
    },
    get features() {
      return seen && lost === null && 1 - 2 * (rotation.x ** 2 + rotation.y ** 2) > 0.28
    },
    get status() {
      return !seen
        ? 'Waiting for movement'
        : lost === null
          ? 'Tracking'
          : outline && last - outline.time < 650
            ? 'Head tracking'
            : 'Holding pose'
    },
  }
}
