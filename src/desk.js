import { Vector3, Quaternion, Euler, MathUtils } from 'three'

const { clamp, smoothstep } = MathUtils
const aspect = 16 / 9
const width = 2.18 // distance between the jacket's shoulder joints
const distance = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y)
export function visible(p, confidence = 0.7) {
  return (
    p &&
    p.x > 0.01 &&
    p.x < 0.99 &&
    p.y > 0.01 &&
    p.y < 0.99 &&
    (p.visibility ?? 1) >= confidence &&
    (p.presence ?? 1) >= confidence
  )
}

// A soft dead band rejects small changes. Large steps need a second sample
// before they can move the rig. Time constants are independent of detector FPS.
export function filter(noise, jump, slow, fast) {
  let value, pending
  return (point, dt) => {
    if (!value) value = point.clone()
    const d = value.distanceTo(point)
    if (d > jump && (!pending || pending.distanceTo(point) > jump)) {
      pending = point.clone()
      return value
    }
    pending = d > jump ? point.clone() : null
    if (d > noise) {
      const tau = MathUtils.lerp(slow, fast, smoothstep(d, noise, jump))
      value.lerp(point, (1 - noise / d) * (1 - Math.exp(-dt / tau)))
    }
    return value
  }
}

// A chest-up camera cannot observe the pelvis. Use the screen shoulder line
// for roll and translation. Only yaw needs estimated depth.
export function shoulders() {
  const center = filter(0.008, 0.16, 130, 44)
  const angles = filter(0.034, 0.42, 165, 58)
  const offset = new Vector3(),
    chest = new Quaternion()
  let neutral, position, span, rotation, baseline
  function update(p, w, dt) {
    if (!visible(p?.[11], 0.6) || !visible(p[12], 0.6)) return false
    const a = p[11],
      b = p[12],
      dx = (a.x - b.x) * aspect,
      dy = b.y - a.y
    if (dx < 0.14 || Math.abs(dy) > dx * 0.75) return false
    const axis = w?.[11],
      other = w?.[12]
    const yaw = Math.atan2(axis?.z - other?.z, axis?.x - other?.x)
    if (!Number.isFinite(yaw) || Math.abs(yaw) > 1.4) return false
    rotation = angles(new Vector3(0, clamp(yaw, -1, 1), Math.atan2(dy, dx)), dt)
    baseline ??= new Vector3()
    const turn = rotation.clone().sub(baseline)
    chest.setFromEuler(new Euler(0, clamp(turn.y, -1, 1), clamp(turn.z, -0.48, 0.48), 'ZYX'))
    // Compensate for foreshortening without allowing a side turn to
    // magnify small wrist errors indefinitely.
    position = center(new Vector3(((a.x + b.x) * aspect) / 2, -(a.y + b.y) / 2, 0), dt)
    const measured = distance(a, b) / Math.max(0.76, Math.cos(rotation.y))
    span = span == null ? measured : MathUtils.damp(span, measured, 4, dt / 1000)
    neutral ??= position.clone()
    offset
      .copy(position)
      .sub(neutral)
      .multiplyScalar(width / span)
    offset.x = clamp(offset.x, -1, 1)
    offset.y = clamp(offset.y, -0.42, 0.42)
    return true
  }
  return {
    offset,
    chest,
    update,
    calibrate() {
      neutral = position?.clone()
      baseline = rotation?.clone()
      offset.setScalar(0)
      chest.identity()
    },
    project(point, side) {
      // A tight crop can leave both shoulders unobservable. Until the
      // first good pair, use the center of a seated portrait as a reference.
      if (!position)
        return new Vector3(
          (point.x - 0.5) * aspect * 3.6 - (side * width) / 2,
          (0.69 - point.y) * 3.6,
          0,
        )
      return new Vector3(point.x * aspect, -point.y, 0)
        .sub(position)
        .multiplyScalar(width / span)
        .sub(new Vector3((side * width) / 2, 0, 0).applyQuaternion(chest))
    },
  }
}

// Solve in chest space so the outside of the jacket follows the wearer.
// A hand in front of the chest can cross the midline, but its elbow stays
// outside the ribcage. No elbow or palm-size estimates are needed for scale.
export function solveArm(goal, side, guide) {
  const upper = 1.24,
    lower = 1.13
  const reach = clamp(goal.length(), 0.32, upper + lower - 0.02)
  const axis = goal.clone().normalize()
  const pole = new Vector3(side * 0.76, -1, -0.58)
  if (guide) pole.lerp(guide, 0.68)
  pole.addScaledVector(axis, -pole.dot(axis))
  if (pole.lengthSq() < 0.001) return null
  const along = (upper ** 2 - lower ** 2 + reach ** 2) / (2 * reach)
  const elbow = axis
    .clone()
    .multiplyScalar(along)
    .addScaledVector(pole.normalize(), Math.sqrt(upper ** 2 - along ** 2))
  clearElbow(elbow, side)
  const lowerArm = axis.multiplyScalar(reach).addScaledVector(elbow, -upper).normalize()
  return { upperArm: elbow, lowerArm }
}

export function clearElbow(dir, side) {
  dir.normalize()
  dir.x = side * Math.max(dir.x * side, 0.06 - 0.48 * smoothstep(dir.z, 0.36, 0.86))
  return dir.normalize()
}

export function clearSleeve(upper, lower, side) {
  clearElbow(upper, side)
  // If the forearm swings inward while interpolating, route it around
  // the front of the jacket even between two valid detector samples.
  const inward = -side * (upper.x * 1.24 + lower.x * 1.13)
  if (inward > 0) {
    const depth = 0.84 * smoothstep(inward, 0, 0.52)
    lower.z = Math.max(lower.z, (depth - 1.24 * upper.z) / 1.13)
    lower.normalize()
  }
}

export function matchHands(hands, arms, time) {
  const costs = hands.map((hand) =>
    arms.map((a, i) => {
      const p = hand.points[0]
      if (!visible(p, 0)) return Infinity
      const previous = time - a.handTime < 350 && a.point
      const wrist = Math.abs(time - a.wristTime) < 240 && a.wrist
      const prior = previous ? distance(previous, p) : 0
      const label = hand.label === (i ? 'Left' : 'Right') ? 0 : 0.13
      if (wrist) return distance(wrist, p) + prior * 0.45 + label * 0.35
      if (previous) return prior + label * 0.36
      return 0.18 + label + Math.max(0, (p.x - 0.5) * (i ? 1 : -1))
    }),
  )
  // Exhaustive assignment is tiny for two hands. Keep an unmatched option
  // so a stale wrist cannot steal a distant hand.
  let best = 0.94,
    pair = [-1, -1]
  for (let i = -1; i < hands.length; i++)
    for (let j = -1; j < hands.length; j++) {
      if (i >= 0 && j === i) continue
      const cost = (costs[i]?.[0] ?? 0.47) + (costs[j]?.[1] ?? 0.47)
      if (cost < best) {
        best = cost
        pair = [i, j]
      }
    }
  return pair.map((i) => hands[i])
}
