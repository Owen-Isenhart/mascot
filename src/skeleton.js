import {
  clearElbow,
  clearSleeve,
  filter,
  matchHands,
  shoulders,
  solveArm,
  visible,
} from './desk.js'
import { Vector3, Quaternion, Matrix4, MathUtils } from 'three'

export const sides = ['left', 'right']
export const digits = ['Thumb', 'Index', 'Middle', 'Ring', 'Little']
const v = (x, y, z) => new Vector3(x, y, z)

const identity = new Quaternion()
const sample = (p) => v(p.x, -p.y, -p.z)
const unit = (x) => (x.lengthSq() > 1e-8 ? x.normalize() : null)
export function frame(right, up) {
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
    wristTime: -Infinity,
    point: null,
    lastArm: -Infinity,
    stepTime: -Infinity,
    handHold: 300,
    confirmed: false,
    samples: 0,
    lastElbow: -Infinity,
    elbowFilter: filter(0.044, 0.55, 110, 32),
    wristFilter: filter(0.046, 0.65, 95, 28),
    localUpper: d.upperArm.clone(),
    localLower: d.lowerArm.clone(),
  }
}
function follow(current, target, dt) {
  if (!target) return
  const angle = current.angleTo(target)
  if (!Number.isFinite(angle) || angle < 0.038) return
  current.slerp(
    target,
    Math.min(
      1 - Math.exp(-dt * (0.008 + Math.min(0.036, angle * 0.04))),
      (dt * 0.009) / Math.max(angle, 0.0001),
    ),
  )
}
function aim(current, target, dt, slow = false) {
  if (!target) return
  const delta = new Quaternion().setFromUnitVectors(current, target)
  const angle = delta.angleTo(identity)
  if (angle < (slow ? 0.001 : 0.024)) return
  current
    .applyQuaternion(
      identity
        .clone()
        .slerp(
          delta,
          Math.min(
            1 - Math.exp(-dt * (slow ? 0.005 : 0.007 + Math.min(0.035, angle * 0.036))),
            (dt * 0.009) / Math.max(angle, 0.0001),
          ),
        ),
    )
    .normalize()
}

// Cache pose observations separately from the hand detector.
function observeArm(a, side, body, p, time, dt) {
  const i = side === 1 ? 0 : 1
  const elbow = p?.[13 + i],
    wrist = p?.[15 + i]
  const inverse = body.chest.clone().invert()
  const hand = a.confirmed && Math.abs(time - a.handTime) < 300 && a.point
  const projected =
    visible(elbow, time - a.lastElbow < 140 ? 0.65 : 0.82) && body.project(elbow, side)
  a.guide = a.measuredElbow = null
  if (
    projected &&
    projected.length() < 2.1 &&
    projected.length() > 0.36 &&
    (projected.x * side > -0.38 || hand)
  ) {
    a.lastElbow = time
    projected.z = 0.12
    a.measuredElbow = a.elbowFilter(projected, dt)
    a.guide = clearElbow(a.measuredElbow.clone().applyQuaternion(inverse), side)
  }
  a.wrist = visible(wrist, 0.72) ? wrist : null
  if (a.wrist) a.wristTime = time
  // For pose-only motion require a credible chain. In particular a lone
  // inferred wrist near the bottom border must never lift a resting arm.
  a.samples = a.guide && visible(wrist, 0.84) && wrist.y < 0.965 ? a.samples + 1 : 0
}

// Merge both asynchronous sources on one monotonic clock per arm. A
// confirmed hand takes precedence even if pose inference runs slowly.
function moveArm(a, side, body, time) {
  const dt = MathUtils.clamp(time - a.stepTime, 0, 80)
  const hand = a.confirmed && time - a.handTime < a.handHold && a.point
  const { guide, measuredElbow, wrist } = a
  let target = null
  if (dt && (hand || (a.samples >= 3 && time - a.wristTime < 180))) {
    const point = body.project(hand || wrist, side)
    if (point && point.length() < 3.8) {
      const inverse = body.chest.clone().invert()
      const wristGoal = a.wristFilter(point, dt).clone()
      if (hand) {
        wristGoal.z = 1.06 + 0.45 * MathUtils.smoothstep(wristGoal.y, 0.1, 1)
        target = solveArm(wristGoal.applyQuaternion(inverse), side, guide)
      } else {
        const forearm = wristGoal.sub(measuredElbow).applyQuaternion(inverse)
        if (forearm.length() > 0.4 && forearm.length() < 2.1 && forearm.x * side > -1.05) {
          forearm.z = Math.max(forearm.z, 0.16)
          target = { upperArm: guide, lowerArm: forearm.normalize() }
        }
      }
    }
  }
  if (target) a.lastArm = time
  const relax = time - a.lastArm > 310
  if (dt && (target || relax)) {
    aim(a.localUpper, target?.upperArm ?? guide ?? a.rest.upperArm, dt, !target && !guide)
    aim(a.localLower, target?.lowerArm ?? a.rest.lowerArm, dt, !target)
    clearSleeve(a.localUpper, a.localLower, side)
  }
  a.stepTime = Math.max(time, a.stepTime)
  a.upperArm.copy(a.localUpper).applyQuaternion(body.chest)
  a.lowerArm.copy(a.localLower).applyQuaternion(body.chest)
  a.hand.copy(a.lowerArm)
}

export function skeleton() {
  const body = shoulders(),
    hips = new Quaternion(),
    arms = [limb(1), limb(-1)]
  let stamp = -Infinity,
    lastGood = -Infinity,
    handsStamp = -Infinity
  function update({ screen: p, world: w, time }) {
    if (time <= stamp) return
    const dt = MathUtils.clamp(time - stamp, 5, 66)
    stamp = time
    const valid = body.update(p, w, dt)
    if (valid) lastGood = time
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1
      observeArm(arms[i], side, body, valid ? p : null, time, dt)
      moveArm(arms[i], side, body, time)
    }
  }
  function hands({ hands, time }) {
    if (time <= handsStamp) return
    const dt = MathUtils.clamp(time - handsStamp, 5, 66)
    const hold = MathUtils.clamp((time - handsStamp) * 1.6, 300, 850)
    handsStamp = time
    const matches = matchHands(hands, arms, time)
    for (const [i, hand] of matches.entries()) {
      if (
        !hand ||
        hand.world?.length !== 21 ||
        !hand.world.every((q) => Number.isFinite(q.x + q.y + q.z))
      )
        continue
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
      a.handHold = hold
      a.confirmed = time - a.handTime < Math.max(450, hold)
      a.point = hand.points[0]
      a.handTime = time
      if (a.confirmed) moveArm(a, i ? -1 : 1, body, time)
    }
  }
  return {
    chest: body.chest,
    hips,
    offset: body.offset,
    arms,
    update,
    hands,
    calibrate: body.calibrate,
    get ready() {
      return stamp - lastGood < 500
    },
    get time() {
      return Math.max(stamp, handsStamp)
    },
  }
}
