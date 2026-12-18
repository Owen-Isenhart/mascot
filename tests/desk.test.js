import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skeleton } from '../src/skeleton.js'

function desk(time) {
  const screen = [],
    world = []
  for (const [id, x] of [
    [11, 0.68],
    [12, 0.32],
  ]) {
    screen[id] = { x, y: 0.68, visibility: 0.98 }
    world[id] = { x: x - 0.5, y: 0, z: 0 }
  }
  return { time, screen, world }
}
function palm(x, y, label = 'Right') {
  return {
    label,
    points: [{ x, y }],
    world: Array.from({ length: 21 }, (_, i) => ({
      x: i ? Math.floor((i - 1) / 4) * 0.02 : 0,
      y: i ? -(1 + ((i - 1) % 4)) * 0.02 : 0,
      z: 0,
    })),
  }
}
test('stationary desk crop rejects noise, outlier yaw and invented lower body motion', () => {
  const rig = skeleton()
  rig.update(desk(0))
  for (let n = 1; n <= 180; n++) {
    const frame = desk(n * 33)
    for (const id of [11, 12]) {
      frame.screen[id].x += Math.sin(n + id) * 0.002
      frame.screen[id].y += Math.cos(n + id) * 0.003
      frame.world[id].z = Math.sin(n + id) * 0.005
      frame.screen[id + 2] = { x: 0.5, y: 1.1, visibility: 1 }
      frame.screen[id + 4] = { x: 0.5, y: 0.7, visibility: 1 }
      frame.screen[id + 12] = { x: Math.abs(Math.sin(n)), y: 0.97, visibility: 1 }
    }
    if (n % 30 === 0) frame.world[11].z = 0.5
    rig.update(frame)
    assert.ok(rig.ready)
    assert.ok(rig.chest.w > 0.999999 && rig.offset.length() < 0.001)
    for (const a of rig.arms) {
      assert.ok(a.upperArm.distanceTo(a.rest.upperArm) < 0.001)
      assert.ok(a.lowerArm.distanceTo(a.rest.lowerArm) < 0.001)
    }
  }
})
test('shoulder turn and lean respond, neutral recenters both without hips', () => {
  const rig = skeleton()
  rig.update(desk(0))
  for (let time = 33; time < 900; time += 33) {
    const data = desk(time)
    data.world[11].z = 0.22
    for (const id of [11, 12]) data.screen[id].x += 0.07
    rig.update(data)
  }
  assert.ok(rig.chest.y > 0.2 && rig.offset.x > 0.3)
  rig.calibrate()
  assert.ok(rig.chest.w === 1 && rig.offset.length() === 0)
})
test('one-off wrist hallucinations never raise a resting forearm', () => {
  const rig = skeleton()
  for (let n = 1; n <= 90; n++) {
    const frame = desk(n * 33)
    frame.screen[13] = { x: 0.7, y: 0.94, visibility: 1 }
    if (n % 3 === 0) frame.screen[15] = { x: 0.58, y: 0.5, visibility: 1 }
    rig.update(frame)
    assert.ok(rig.arms[0].lowerArm.y < -0.95)
  }
})
test('intentional reach with hidden elbow clears jacket and settles after loss', () => {
  const rig = skeleton(),
    a = rig.arms[0]
  for (let n = 0; n < 60; n++) {
    const time = n * 33
    rig.update(desk(time))
    const x = 0.76 - 0.31 * Math.min(1, n / 32)
    rig.hands({ time: time + 4, hands: [palm(x, 0.58, n % 2 ? 'Right' : 'Left')] })
    assert.ok(a.upperArm.x > 0 || a.upperArm.z > 0.36)
    assert.ok(rig.arms[1].upperArm.distanceTo(rig.arms[1].rest.upperArm) < 0.001)
  }
  const wrist = a.upperArm.clone().multiplyScalar(1.24).addScaledVector(a.lowerArm, 1.13)
  assert.ok(wrist.x < -0.65 && wrist.z > 0.74, JSON.stringify(wrist))
  const before = a.lowerArm.clone()
  for (let t = 2000; t < 2200; t += 33) rig.update(desk(t))
  assert.ok(before.angleTo(a.lowerArm) < 0.05)
  for (let t = 2200; t < 4200; t += 33) rig.update(desk(t))
  assert.ok(a.lowerArm.y < -0.94)
})
test('hand-only updates animate arms even when the shoulder detector stalls', () => {
  const rig = skeleton()
  for (let time = 0; time < 3200; time += 400) rig.hands({ time, hands: [palm(0.73, 0.4)] })
  assert.ok(rig.arms[0].lowerArm.y > 0.5)
  const before = rig.arms[0].lowerArm.clone()
  rig.update(desk(900))
  assert.ok(before.distanceTo(rig.arms[0].lowerArm) < 1e-6)
})
