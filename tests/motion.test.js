import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Euler, Quaternion } from 'three'
import { measureHeads, motion } from '../src/motion.js'
import { readFileSync } from 'node:fs'
const face = (yaw = 0, pitch = 0) => ({
  x: 0.4,
  y: 0.5,
  radius: 0.23,
  rotation: new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ')).toArray(),
  expression: [1, 1, 0.2, 0.1, 0],
})
test('back of head follows location and suppresses features, then returns smoothly', () => {
  const m = motion()
  m.update(face(0.96), 100)
  assert.ok(m.features)
  for (let t = 133; t < 1000; t += 33) {
    m.body({ heads: [{ x: 0.54, y: 0.4, radius: 0.23, visible: 0.02, area: 800 }], torso: 0.5 }, t)
    const prior = m.rotation.clone()
    m.update(null, t)
    assert.ok(prior.angleTo(m.rotation) < 0.15)
    assert.equal(m.features, false)
  }
  assert.ok(m.center.x > 0.53)
  assert.ok(Math.abs(m.rotation.y) > 0.98)
  const previous = m.rotation.clone()
  m.update(face(), 1000)
  assert.ok(m.rotation.angleTo(previous) < 0.26)
  for (let t = 1033; t < 1650; t += 33) m.update(face(), t)
  assert.ok(m.features)
  assert.ok(Math.abs(m.rotation.y) < 0.02)
})
test('upward loss continues pitch, then holds a steady pose without a mask', () => {
  const m = motion()
  m.update(face(0.1, -0.85), 10)
  for (let t = 43; t < 900; t += 33) m.update(null, t)
  assert.equal(m.status, 'Holding pose')
  assert.ok(m.rotation.x < -0.57)
  const before = m.rotation.clone()
  m.update(null, 5000)
  assert.deepEqual(before, m.rotation)
  assert.equal(m.center.x, 0.4)
})
test('hair alone locates head, ignores noise and never returns dense camera data', () => {
  const hair = new Float32Array(10000),
    empty = new Float32Array(10000)
  for (let y = 10; y < 40; y++) hair.fill(1, y * 100 + 40, y * 100 + 60)
  hair[0] = 1
  const body = measureHeads(100, 100, hair, empty, empty)
  assert.equal(body.heads.length, 1)
  assert.equal(body.heads[0].x, 0.5)
  assert.equal(JSON.stringify(body).length < 200, true)
  const m = motion()
  m.body(body, 100)
  m.update(null, 100)
  assert.equal(m.status, 'Head tracking')
  assert.equal(m.features, false)
})
test('renderer only accepts scene buffers and imported image textures', () => {
  const shader = readFileSync('src/composite.glsl', 'utf8')
  assert.deepEqual(shader.match(/uniform sampler2D[^;]+/g), [
    'uniform sampler2D surface,depthMap,picture,bodyColor,bodyDepth',
  ])
  assert.doesNotMatch(
    readFileSync('src/stage.js', 'utf8'),
    /VideoTexture|CanvasTexture|drawImage|getUserMedia/,
  )
  assert.doesNotMatch(readFileSync('index.html', 'utf8'), /<video/)
})

test('camera access stays outside the OBS source and snapshots only use the stage', () => {
  const obs = readFileSync('public/obs.html', 'utf8')
  assert.doesNotMatch(obs, /getUserMedia|mediaDevices|<video/)
  const ui = readFileSync('src/main.js', 'utf8')
  assert.match(ui, /a.href = canvas.toDataURL\(\)/)
  assert.doesNotMatch(ui, /capture\.canvas\.toDataURL|pending\.convertToBlob|view\.image\(pending/)
})
