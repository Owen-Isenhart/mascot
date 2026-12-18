import { Vector3, Quaternion, Matrix4, MathUtils } from 'three'

export const sides = ['left', 'right']
export const digits = ['Thumb', 'Index', 'Middle', 'Ring', 'Little']
const v = (x, y, z) => new Vector3(x, y, z)
const vertical = v(0, 1, 0)
const identity = new Quaternion()
const sample = (p) => v(p.x, -p.y, -p.z)
const visible = (p) =>
  p &&
  Number.isFinite(p.x + p.y) &&
  (p.visibility ?? 1) > 0.46 &&
  p.x > -0.03 &&
  p.x < 1.03 &&
  p.y > -0.03 &&
  p.y < 1.03
const unit = (x) => (x.lengthSq() > 1e-8 ? x.normalize() : null)
function frame(right, up) {
  const z = unit(right.clone().cross(up))
  if (!z) return null
  const x = right.clone().normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z))
}
function rest(sign) {
  return {
    upperArm: v(sign * 0.24, -1, 0.02).normalize(),
    lowerArm: v(sign * 0.05, -1, 0.17).normalize(),
    upperLeg: v(sign * 0.06, -1, 0.07).normalize(),
    lowerLeg: v(0, -1, -0.07).normalize(),
    foot: v(sign * 0.12, -0.1, 1).normalize(),
    hand: v(sign * 0.08, -1, 0.14).normalize(),
  }
}
function limb(sign) {
  const d = rest(sign)
  return {
    ...d,
    rest: rest(sign),
    palm: new Quaternion(),
    fingers: Array.from({ length: 5 }, () => [v(0, -1, 0), v(0, -1, 0), v(0, -1, 0)]),
    handTime: -Infinity,
    wrist: null,
    last: {},
  }
}
function follow(current, target, dt) {
  if (!target) return
  const angle = current.angleTo(target)
  if (!Number.isFinite(angle)) return
  current.slerp(
    target,
    Math.min(
      1 - Math.exp(-dt * (0.015 + Math.min(0.052, angle * 0.09))),
      (dt * 0.009) / Math.max(angle, 0.0001),
    ),
  )
}
function aim(current, target, dt, slow = false) {
  if (!target) return
  const delta = new Quaternion().setFromUnitVectors(current, target)
  const angle = delta.angleTo(identity)
  current
    .applyQuaternion(
      identity
        .clone()
        .slerp(
          delta,
          Math.min(
            1 - Math.exp(-dt * (slow ? 0.005 : 0.02 + Math.min(0.05, angle * 0.066))),
            (dt * 0.014) / Math.max(angle, 0.0001),
          ),
        ),
    )
    .normalize()
}
// Camera-space bone directions use fixed avatar lengths, never the noisy measured lengths.
// Only the body detector can update pelvis, chest or limbs.
export function skeleton() {
  const chest = new Quaternion(),
    hips = new Quaternion(),
    offset = v(),
    arms = [limb(1), limb(-1)]
  let stamp = 0,
    lastGood = -Infinity,
    reference = null,
    center = null,
    handsStamp = 0
  function update({ screen: p, world: w, time }) {
    if (time < stamp) return
    const dt = MathUtils.clamp(time - stamp, 5, 66)
    stamp = time
    const ok = (...ids) =>
      ids.every((i) => visible(p?.[i]) && w?.[i] && Number.isFinite(w[i].x + w[i].y + w[i].z))
    const between = (a, b) => sample(w[b]).sub(sample(w[a]))
    const shoulders = ok(11, 12),
      pelvis = ok(23, 24)
    if (shoulders) {
      lastGood = time
      const up = pelvis ? between(23, 11).add(between(24, 12)) : vertical
      const axis = between(12, 11)
      if (axis.length() > 0.09) follow(chest, frame(axis, up), dt)
      if (pelvis) follow(hips, frame(between(24, 23), vertical), dt)
      // Keep the framing stable when the camera crops the hips.
      if (pelvis) {
        center = v((p[23].x + p[24].x) / 2, (p[23].y + p[24].y) / 2, 0)
        if (!reference) reference = center.clone()
        const delta = center.clone().sub(reference)
        offset.lerp(
          v(MathUtils.clamp(delta.x * 14, -4, 4), MathUtils.clamp(-delta.y * 8, -2, 2), 0),
          1 - Math.exp(-dt * 0.017),
        )
      }
    }
    for (let i = 0; i < 2; i++) {
      const a = arms[i]
      a.wrist = ok(15 + i) ? p[15 + i] : null
      for (const [key, l, r] of [
        ['upperArm', 11, 13],
        ['lowerArm', 13, 15],
        ['upperLeg', 23, 25],
        ['lowerLeg', 25, 27],
        ['foot', 29, 31],
        ['hand', 15, 19],
      ]) {
        const target = ok(l + i, r + i) ? unit(between(l + i, r + i)) : null
        if (target) {
          aim(a[key], target, dt)
          a.last[key] = time
        } else if (time - (a.last[key] ?? 0) > 330) {
          aim(a[key], key === 'hand' ? a.lowerArm : a.rest[key], dt, true)
        }
      }
    }
  }
  function hands({ hands, time }) {
    const dt = MathUtils.clamp(time - handsStamp, 5, 66)
    handsStamp = time
    const taken = new Set()
    const matches = []
    for (const hand of hands) {
      for (let i = 0; i < 2; i++) {
        const wrist = arms[i].wrist,
          p = hand.points[0]
        // MediaPipe assumes mirrored input for its handedness classification.
        const fallback = hand.label === 'Right' ? 0 : 1
        const cost = wrist
          ? Math.hypot(((p.x - wrist.x) * 16) / 9, p.y - wrist.y)
          : fallback === i
            ? 0.34
            : 1
        if (cost < 0.42) matches.push({ i, hand, cost })
      }
    }
    for (const { i, hand } of matches.sort((a, b) => a.cost - b.cost)) {
      if (taken.has(i) || taken.has(hand)) continue
      taken.add(i)
      taken.add(hand)
      const a = arms[i],
        p = hand.world.map(sample)
      const palm = frame(
        p[5]
          .clone()
          .sub(p[17])
          .multiplyScalar(i ? -1 : 1),
        p[0].clone().sub(p[9]),
      )
      if (!palm) continue
      if (time - a.handTime > 350) a.palm.copy(palm)
      else follow(a.palm, palm, dt)
      for (let f = 0; f < 5; f++)
        for (let j = 0; j < 3; j++) {
          const k = 1 + 4 * f + j
          const target = unit(p[k + 1].clone().sub(p[k]))
          if (target) {
            if (time - a.handTime > 350) a.fingers[f][j].copy(target)
            else aim(a.fingers[f][j], target, dt)
          }
        }
      a.handTime = time
    }
  }
  return {
    chest,
    hips,
    offset,
    arms,
    update,
    hands,
    calibrate() {
      reference = center?.clone() ?? null
      offset.setScalar(0)
    },
    get ready() {
      return stamp - lastGood < 500
    },
    get time() {
      return Math.max(stamp, handsStamp)
    },
  }
}
