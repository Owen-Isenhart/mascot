import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skeleton } from '../src/skeleton.js'
import { controls, expressionFilter } from '../src/expression.js'
import { faceRegion } from '../src/region.js'
import { motion } from '../src/motion.js'
import { avatar } from '../src/avatar.js'
function fixture() {
  const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }))
  for (const [id, x, y] of [
    [11, 0.18, -0.48],
    [12, -0.18, -0.48],
    [13, 0.43, -0.5],
    [14, -0.39, -0.5],
    [15, 0.5, -0.8],
    [16, -0.64, -0.5],
    [23, 0.12, 0],
    [24, -0.12, 0],
    [25, 0.13, 0.45],
    [26, -0.13, 0.45],
    [27, 0.14, 0.86],
    [28, -0.14, 0.86],
  ]) {
    world[id] = { x, y, z: 0 }
  }
  return {
    world,
    screen: world.map((p) => ({ x: p.x * 0.48 + 0.5, y: p.y * 0.48 + 0.5, visibility: 1 })),
  }
}
test('arms follow independent directions and hidden elbows ease back to rest', () => {
  const rig = skeleton(),
    data = fixture()
  for (let t = 0; t < 600; t += 33) rig.update({ ...data, time: t })
  assert.ok(rig.arms[0].lowerArm.y > 0.9)
  assert.ok(rig.arms[1].lowerArm.x < -0.96)
  data.screen[13].visibility = 0.01
  for (let t = 600; t < 2200; t += 33) rig.update({ ...data, time: t })
  assert.ok(rig.arms[0].lowerArm.y < -0.9)
  assert.ok(rig.arms[1].lowerArm.x < -0.96)
})
test('head rotation and disappearance do not move the jacket or arms', () => {
  const a = avatar(),
    rig = skeleton(),
    m = motion()
  const data = fixture()
  for (let t = 0; t < 600; t += 33) rig.update({ ...data, time: t })
  const matrices = () => {
    a.update(rig, 0x556677)
    a.group.updateMatrixWorld()
    return a.group.children.map((c) => c.matrixWorld.toArray())
  }
  const before = matrices()
  for (let t = 600; t < 1800; t += 33) {
    data.world[0].y -= 0.05
    rig.update({ ...data, time: t })
    m.update(
      t < 900
        ? { x: 0.7, y: 0.1, radius: 0.4, rotation: [0.6, 0, 0, 0.8], expression: [1, 1, 0, 0, 0] }
        : null,
      t,
    )
  }
  const after = matrices()
  assert.ok(
    before.every((arr, i) => arr.every((value, j) => Math.abs(value - after[i][j]) < 0.002)),
  )
})
test('frowns, smiles, speech and one raised eyebrow remain independent', () => {
  const c = controls({
    mouthSmileLeft: 0.8,
    mouthFrownRight: 0.5,
    browOuterUpLeft: 0.85,
    jawOpen: 0.3,
    mouthPucker: 0.4,
  })
  assert.equal(c.left.frown, 0)
  assert.equal(c.right.smile, 0)
  assert.ok(c.left.smile > 0.9 && c.right.frown > 0.9 && c.open > 0.45 && c.round > 0.3)
  assert.equal(c.left.outer, 0.85)
  assert.equal(c.right.outer, 0)
  const filter = expressionFilter()
  filter.update({ jawOpen: 0.1 }, 33)
  filter.calibrate()
  filter.update({ jawOpen: 0.1 }, 33)
  assert.equal(filter.values.open, 0)
})
test('small faces receive bounded aspect-preserving detector crops', () => {
  const p = fixture().screen
  p[7].x = 0.48
  p[8].x = 0.52
  const r = faceRegion(p)
  assert.ok(r.size < 0.5 && r.x >= 0 && r.x + r.size <= 1)
  p[7].visibility = 0.2
  assert.equal(faceRegion(p), null)
})
