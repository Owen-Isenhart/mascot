// A file-backed camera with visible shoulders, arms and hands. Optional local VRM.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
const { FIXTURE, VRM, CHROME } = process.env
assert.ok(FIXTURE, 'Supply a Y4M file showing a person with visible shoulders')
const browser = await chromium.launch({
  executablePath: CHROME || '/usr/bin/chromium',
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-video-capture=' + resolve(FIXTURE),
  ],
})
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.setDefaultTimeout(90000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => {
    if (/Shader Error|INVALID_OPERATION/.test(m.text())) errors.push(m.text())
  })
  mkdirSync('test-results', { recursive: true })
  await p.goto('http://127.0.0.1:5173')
  await p.waitForSelector('#models img')
  if (VRM) {
    await p.setInputFiles('#file', VRM)
    await p.waitForFunction(() =>
      document.querySelector('#name').textContent.toLowerCase().endsWith('.vrm'),
    )
    await p.click('#float')
    await p.screenshot({ path: 'test-results/vrm-float.png' })
  }
  await p.click('#head')
  await p.screenshot({ path: 'test-results/' + (VRM ? 'vrm' : 'rest') + '.png' })
  await p.click('#start')
  await p.waitForFunction(
    () =>
      /pose \d+ ms/.test(document.querySelector('#stats').textContent) &&
      /hands \d+ ms/.test(document.querySelector('#stats').textContent),
  )
  if (process.env.REQUIRE_HANDS)
    await p.waitForFunction(() => /[12] found/.test(document.querySelector('#stats').textContent))
  await p.waitForTimeout(2000)
  console.log(await p.locator('#stats').textContent())
  await p.screenshot({ path: 'test-results/' + (VRM ? 'vrm-live' : 'body') + '.png' })
  await p.click('#fingers')
  await p.waitForFunction(() => !document.querySelector('#stats').textContent.includes('hands'))
  await p.click('#float')
  await p.waitForFunction(() => !document.querySelector('#stats').textContent.includes('pose'))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
