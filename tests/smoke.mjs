// Run against npm start, with a local Y4M file containing one front-facing person.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { WebSocket } from 'ws'
import { once } from 'node:events'
const fixture = process.env.FIXTURE
assert.ok(fixture, 'Set FIXTURE to a Y4M video containing a face')
const origin = 'http://127.0.0.1:5173'
const outsider = new WebSocket('ws://127.0.0.1:5173/camera/v2', { origin: 'https://example.org' })
await assert.rejects(once(outsider, 'open'))
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-video-capture=' + resolve(fixture),
  ],
})
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.setDefaultTimeout(60000)
  const failures = []
  p.on('console', (m) => {
    if (/Shader Error|INVALID_OPERATION|Uncaught/.test(m.text())) failures.push(m.text())
  })
  p.on('pageerror', (e) => failures.push(String(e)))
  let packet
  await p.routeWebSocket('**/camera/v2', (ws) =>
    ws.onMessage((data) => {
      packet = data
      ws.send('ok')
    }),
  )
  const output = 'test-results/'
  mkdirSync(output, { recursive: true })
  async function shot(name) {
    await p.screenshot({ path: output + name + '.png' })
  }
  await p.goto(origin)
  await p.waitForSelector('#models img')
  await shot('studio')
  await p.setInputFiles('#file', {
    name: 'square.obj',
    mimeType: 'text/plain',
    buffer: Buffer.from('v -1 -1 0\nv 1 -1 0\nv 1 1 0\nv -1 1 0\nf 1 2 3 4\n'),
  })
  await p.getByRole('heading', { name: 'square.obj' }).waitFor()
  await p.click('#align')
  await p.dragAndDrop('#leftPin', '#mouthPin')
  await p.click('#done')
  await p.setInputFiles('#file', 'examples/Jade.glb')
  await p.getByRole('heading', { name: 'Jade.glb' }).waitFor()
  await shot('jade')
  await p.click('#models button:first-child')
  await p.click('#head')
  await p.click('#start')
  await p.waitForFunction(() => document.querySelector('#status').textContent === 'Tracking')
  await p.waitForFunction(() => /mask \d+ ms/.test(document.querySelector('#stats').textContent))
  console.log(await p.locator('#stats').textContent())
  await shot('head')
  await p.click('#sky')
  await shot('sky')
  await p.click('#float')
  await shot('floating')
  await p.click('#obs')
  const url = await p.inputValue('#link')
  await p.click('#copy')
  await p.click('#obsClose')
  const receiver = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  receiver.on('pageerror', (e) => failures.push(String(e)))
  await receiver.goto(url)
  await receiver.waitForFunction(
    () =>
      document.querySelector('canvas').getContext('2d').getImageData(0, 0, 1, 1).data[3] === 255,
  )
  await receiver.screenshot({ path: output + 'obs.png' })
  await p.click('#obs')
  await p.click('#transparent')
  await p.click('#obsClose')
  await receiver.waitForFunction(() => {
    const ctx = document.querySelector('canvas').getContext('2d')
    return (
      ctx.getImageData(0, 0, 1, 1).data[3] === 0 && ctx.getImageData(640, 360, 1, 1).data[3] === 255
    )
  })
  await receiver.screenshot({ path: output + 'cutout.png', omitBackground: true })
  await p.click('#output')
  for (let i = 0; i < 100 && !packet; i++) await p.waitForTimeout(150)
  assert.equal(packet?.length, 1280 * 720 * 4)
  const frame = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      '1280x720',
      '-i',
      'pipe:0',
      '-vf',
      'vflip,format=yuv420p',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    { input: packet, maxBuffer: 2000000 },
  )
  assert.equal(frame.length, 1280 * 720 * 1.5)
  assert.ok(
    Math.abs(frame[0] - frame[360 * 1280 + 640]) > 10,
    'Output should contain a visible model',
  )
  await p.click('#output')
  // Force actual detector loss without giving the renderer synthetic landmarks.
  await p.evaluate(() => {
    const proto = OffscreenCanvasRenderingContext2D.prototype
    window.originalDraw = proto.drawImage
    proto.drawImage = function () {
      this.fillStyle = '#ff00ff'
      this.fillRect(0, 0, this.canvas.width, this.canvas.height)
    }
  })
  await p.waitForFunction(() => document.querySelector('#status').textContent === 'Holding pose')
  for (const mode of ['float', 'head']) {
    await p.click('#' + mode)
    await p.waitForTimeout(1100)
    const counts = await receiver.evaluate(() => {
      const pixels = document
        .querySelector('canvas')
        .getContext('2d')
        .getImageData(0, 0, 1280, 720).data
      let leaked = 0,
        orange = 0
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 245 && pixels[i + 1] < 10 && pixels[i + 2] > 245) leaked++
        if (pixels[i] > 160 && pixels[i + 1] < 185 && pixels[i + 2] < 100 && pixels[i + 3] > 200)
          orange++
      }
      return { leaked, orange }
    })
    assert.equal(counts.leaked, 0)
    assert.ok(counts.orange > 5000, mode + ' lost the avatar')
    await shot('lost-' + mode)
  }
  await p.evaluate(
    () => (OffscreenCanvasRenderingContext2D.prototype.drawImage = window.originalDraw),
  )
  await p.waitForFunction(() => document.querySelector('#status').textContent === 'Tracking')
  await p.click('#showEyes')
  await p.click('#showMouth')
  await shot('plain')
  await p.click('#start')
  await p.waitForFunction(() => document.querySelector('#status').textContent === 'Preview')
  await receiver.waitForFunction(
    () =>
      document.querySelector('canvas').getContext('2d').getImageData(640, 360, 1, 1).data[3] === 0,
  )
  assert.deepEqual(failures, [])
  console.log(
    'Camera, mask, placement, import, background, OBS relay, alpha, disconnect and FFmpeg checks passed',
  )
} finally {
  await browser.close()
}
