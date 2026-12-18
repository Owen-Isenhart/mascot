import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { parse, presets, make, dispose } from '../src/models.js'
import { fitSilhouette } from '../src/fit.js'
test('all starters have finite visible bounds', () => {
  for (const key in presets) {
    const model = make(key)
    const b = new Box3().setFromObject(model, true)
    assert.ok(b.containsPoint(new Vector3()))
    assert.ok(b.max.y < 1.7)
    dispose(model)
  }
})
test('offset, non-unit imports center and scale uniformly', async () => {
  const obj = await parse(new File(['v 4 5 6\nv 104 5 6\nv 4 55 6\nf 1 2 3\n'], 'test.obj'))
  const box = new Box3().setFromObject(obj, true)
  assert.ok(box.getCenter(new Vector3()).length() < 1e-5)
  assert.deepEqual(box.getSize(new Vector3()).toArray(), [2, 1, 0])
  dispose(obj)
})
test('empty imports fail safely', async () => {
  await assert.rejects(parse(new File(['# no faces'], 'test.obj')), /no usable/)
  await assert.rejects(parse(new File([''], 'test.txt')), /Choose/)
})
test('placement avoids a large center hole', () => {
  const pixels = new Uint8Array(256 * 144 * 4)
  for (let x = 88; x < 168; x++)
    for (let y = 35; y < 99; y++) if (x < 120 || x > 148) pixels[4 * (256 * y + x) + 3] = 255
  const fit = fitSilhouette(pixels, 256, 144)
  assert.ok(fit.rightPin[0] < -0.2)
  assert.ok(fit.leftPin[0] < fit.rightPin[0])
  assert.ok(fit.mouthPin[1] > fit.leftPin[1])
  assert.ok(fit.scale > 1 && fit.scale < 2)
})
