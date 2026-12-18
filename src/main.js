import { obsControls } from './obs'
import '@fontsource-variable/inter/index.css'
import './style.css'
import {
  createIcons,
  Settings2,
  Radio,
  Maximize,
  Video,
  Camera,
  RotateCcw,
  Plus,
  Box,
  UserRound,
  ScanFace,
  Pipette,
  ImagePlus,
  X,
} from 'lucide'
import { make, presets, parse, dispose } from './models'
import { stage } from './stage'
import { tracker, bridge } from './camera'
createIcons({
  icons: {
    Settings2,
    Radio,
    Maximize,
    Video,
    Camera,
    RotateCcw,
    Plus,
    Box,
    UserRound,
    ScanFace,
    Pipette,
    ImagePlus,
    X,
  },
})
const $ = (id) => document.getElementById(id),
  video = document.createElement('video'),
  canvas = $('stage')
let timer
function notify(message) {
  clearTimeout(timer)
  $('notice').textContent = message
  $('notice').hidden = false
  timer = setTimeout(() => ($('notice').hidden = true), 5400)
}
video.muted = true
video.playsInline = true
video.disablePictureInPicture = true
video.disableRemotePlayback = true
const pending = new OffscreenCanvas(1280, 720)
const capture = pending.getContext('2d', { alpha: false })
const view = stage(canvas),
  tracking = tracker(view, notify, () => {
    dirty = true
    if (document.hidden) render(performance.now())
  }),
  obs = obsControls(notify),
  output = bridge(view, $('output'), notify, obs)
let live = false,
  editing = false,
  turn = 0,
  dirty = true,
  current,
  frameId
const defaults = {
  leftPin: [-0.3, -0.03],
  rightPin: [0.3, -0.03],
  mouthPin: [0, 0.29],
  eyeSize: 0.255,
  mouthSize: 0.36,
  softness: 0.48,
  x: 0,
  y: 0,
  scale: 1,
  deskZoom: 1,
  fingers: true,
  jacket: '#424958',
  joinStrength: 0.88,
  light: 2.15,
  pitch: 0,
  yaw: 0,
  roll: 0,
  showEyes: true,
  showBrows: true,
  showMouth: true,
}
const s = { floating: true, backdrop: 3, color: '#a4dbc5', mirror: true }
const sliders = []
function range(parent, key, title, min, max, unit = '%') {
  const div = document.createElement('div')
  div.innerHTML =
    '<label for="' +
    key +
    '">' +
    title +
    '<output></output></label><input id="' +
    key +
    '" type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="0.005">'
  $(parent).append(div)
  const el = $(key)
  el.oninput = () => {
    s[key] = +el.value
    refresh()
  }
  sliders.push(() => {
    div.hidden = key === 'joinStrength' && s.floating
    el.value = s[key]
    el.style.setProperty('--pos', (100 * (s[key] - min)) / (max - min) + '%')
    div.querySelector('output').value =
      Math.round(s[key] * (unit === '°' ? 180 / Math.PI : 100)) + unit
  })
}
range('bodyOptions', 'deskZoom', 'Framing', 0.72, 1.2)
range('fitControls', 'scale', 'Scale', 0.35, 2)
range('fitControls', 'y', 'Vertical offset', -0.8, 0.8)
range('fitControls', 'joinStrength', 'Collar shadow', 0, 1)
range('adjust', 'yaw', 'Turn', -Math.PI, Math.PI, '°')
range('adjust', 'pitch', 'Tilt', -Math.PI, Math.PI, '°')
range('adjust', 'roll', 'Roll', -Math.PI, Math.PI, '°')
range('fitControls', 'x', 'Horizontal offset', -0.8, 0.8)
range('adjust', 'eyeSize', 'Eye size', 0.05, 0.55)
range('adjust', 'mouthSize', 'Mouth size', 0.08, 0.7)
range('adjust', 'softness', 'Edge softness', 0.1, 0.95)
range('adjust', 'light', 'Key light', 0, 5)
const pins = ['leftPin', 'rightPin', 'mouthPin']
for (const name of pins) {
  const el = document.createElement('button')
  el.id = name
  el.title = name.replace('Pin', ' point')
  $('pins').append(el)
  el.onpointerdown = (e) => el.setPointerCapture(e.pointerId)
  el.onpointermove = (e) => {
    if (!el.hasPointerCapture(e.pointerId)) return
    const rect = canvas.getBoundingClientRect(),
      r = rect.height * 0.292
    s[name] = [
      (e.clientX - rect.left - rect.width * 0.5) / r,
      (e.clientY - rect.top - rect.height * 0.525) / r,
    ].map((v) => Math.min(1, Math.max(-1, v)))
    refresh()
  }
}
function refresh() {
  $('preview').classList.toggle('full', !s.floating)
  $('bodyOptions').hidden = s.floating
  $('fingers').checked = s.fingers
  tracking.configure(!s.floating, s.fingers)
  dirty = true
  for (const update of sliders) update()
  for (const key of ['showEyes', 'showBrows', 'showMouth', 'mirror']) $(key).checked = s[key]
  $('float').classList.toggle('selected', s.floating)
  $('head').classList.toggle('selected', !s.floating)
  $('color').value = s.color
  const selected = [
    'neutral',
    s.color === '#bfb4ed' ? 'lavender' : s.color === '#acd4ed' ? 'sky' : 'solid',
    'photo',
    'neutral',
  ][s.backdrop]
  document
    .querySelectorAll('.backgrounds button')
    .forEach((el) => el.classList.toggle('selected', el.id === selected))
  const vrm = !!current?.model.performer
  $('coat').hidden = s.floating || vrm
  $('align').hidden = vrm
  $('fit').hidden = vrm && !s.floating
  $('jacket').value = s.jacket
  for (const name of pins) {
    const [x, y] = s[name]
    $(name).style.left = 50 + x * 0.292 * 56.25 + '%'
    $(name).style.top = 52.5 + y * 0.292 * 100 + '%'
    const size = name === 'mouthPin' ? s.mouthSize : s.eyeSize
    $(name).style.width = size * 32.85 + '%'
    $(name).style.height = size * 34 + '%'
  }
  $('refit').hidden = !current?.custom
  $('editor').hidden = $('pins').hidden = !editing
  $('normal').hidden = $('start').hidden = $('expand').hidden = $('snap').hidden = editing
  $('home').hidden = !turn || live || editing
  $('start').querySelector('span').textContent = live ? 'Stop camera' : 'Start camera'
  $('output').disabled = editing
  for (const id of ['float', 'head', 'output'])
    $(id).setAttribute(
      'aria-pressed',
      String($(id).classList.contains(id === 'output' ? 'on' : 'selected')),
    )
  if (current)
    localStorage.setItem(
      'fit:' + current.key,
      JSON.stringify(Object.fromEntries(Object.keys(defaults).map((k) => [k, s[k]]))),
    )
}
function select(entry, reset = false) {
  current?.el.classList.remove('selected')
  current = entry
  entry.el.classList.add('selected')
  $('name').textContent = entry.name
  view.pivot.clear()
  view.pivot.add(entry.model)
  if (entry.model.performer) {
    editing = false
    s.floating = false
    obs.setLive(live)
  }
  if (entry.custom && !entry.model.performer && !entry.fit) entry.fit = view.autoFit()
  Object.assign(
    s,
    structuredClone(defaults),
    entry.fit,
    entry.name === 'Morel'
      ? { leftPin: [-0.26, 0.17], rightPin: [0.26, 0.17], mouthPin: [0, 0.44] }
      : {},
    reset ? {} : JSON.parse(localStorage.getItem('fit:' + entry.key) || '{}'),
  )
  turn = 0
  refresh()
}
function add(name, model, key = name, custom = false) {
  const el = document.createElement('button'),
    img = new Image(),
    label = document.createElement('span')
  label.textContent = name
  el.append(img, label)
  $('models').append(el)
  const entry = { name, model, el, key, custom }
  el.onclick = () => select(entry)
  select(entry)
  view.draw(
    { ...s, floating: true, scale: 1.22, y: 0, x: 0, color: '#28292d', backdrop: 1 },
    false,
    false,
    0,
    false,
  )
  const thumb = document.createElement('canvas')
  thumb.width = 290
  thumb.height = 250
  thumb.getContext('2d').drawImage(canvas, 222, 0, 836, 720, 0, 0, 290, 250)
  img.src = thumb.toDataURL()
  if (custom) {
    el.title = 'Right click to remove'
    el.oncontextmenu = (e) => {
      e.preventDefault()
      if (entry === current) select(first)
      el.remove()
      dispose(model)
    }
    el.scrollIntoView({ block: 'nearest' })
  }
  return entry
}
const [first] = Object.keys(presets).map((name) => add(name, make(name)))
select(first)
$('refit').onclick = () => {
  Object.assign(s, view.autoFit(s))
  refresh()
}
$('reset').onclick = () => select(current, true)
$('float').onclick = () => {
  s.floating = true

  refresh()
}
$('head').onclick = () => {
  s.floating = false

  refresh()
}
for (const key of ['mirror', 'showEyes', 'showBrows', 'showMouth'])
  $(key).onchange = () => {
    s[key] = $(key).checked
    refresh()
  }
$('align').onclick = () => {
  obs.setLive(false)
  output.stop()
  turn = 0
  editing = true
  refresh()
}
$('done').onclick = () => {
  editing = false
  obs.setLive(live)
  refresh()
}
$('neutral').onclick = () => {
  s.backdrop = 3
  refresh()
}
$('calibrate').onclick = () => {
  if (!live) return notify('Start your camera first.')
  const calibrated = view.calibrate()
  notify(
    calibrated
      ? 'Neutral expression and position set.'
      : 'Position centered. Face the camera to calibrate your expression.',
  )
}
$('fingers').onchange = () => {
  s.fingers = $('fingers').checked
  refresh()
}
$('jacket').oninput = (e) => {
  s.jacket = e.target.value
  refresh()
}
function color(value) {
  s.color = value
  s.backdrop = 1
  refresh()
}
$('lavender').onclick = () => color('#bfb4ed')
$('sky').onclick = () => color('#acd4ed')
$('color').oninput = (e) => color(e.target.value)
$('photo').onclick = () => $('image').click()
$('image').onchange = async (e) => {
  try {
    const file = e.target.files[0]
    if (!file) return
    const url = URL.createObjectURL(file),
      img = new Image()
    img.src = url
    try {
      await img.decode()
    } finally {
      URL.revokeObjectURL(url)
    }
    view.image(img)
    s.backdrop = 2
    refresh()
  } catch {
    notify('Cannot open this image')
  } finally {
    e.target.value = ''
  }
}
$('upload').onclick = () => $('file').click()
async function load(file) {
  if (!file) return
  try {
    const model = await parse(file)
    add(file.name, model, file.name + file.size + file.lastModified, true)
  } catch (e) {
    notify('Import failed · ' + e.message)
  }
}
$('file').onchange = (e) => {
  load(e.target.files[0])
  e.target.value = ''
}
window.ondragover = (e) => e.preventDefault()
window.ondrop = (e) => {
  e.preventDefault()
  load(e.dataTransfer.files[0])
}
canvas.onpointerdown = (e) => {
  if (!live && !editing) canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove = (e) => {
  if (canvas.hasPointerCapture(e.pointerId)) {
    turn += e.movementX * 0.01
    refresh()
  }
}
$('home').onclick = () => {
  turn = 0
  refresh()
}
$('expand').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : $('preview').requestFullscreen()
$('snap').onclick = () => {
  view.draw(s, live, editing, turn, false)
  const a = document.createElement('a')
  a.href = canvas.toDataURL()
  a.download = 'mascot.png'
  a.click()
}
const dialog = document.querySelector('dialog')
async function devices() {
  const items = (await navigator.mediaDevices.enumerateDevices()).filter(
    (d) => d.kind === 'videoinput' && !d.label.startsWith('Mascot'),
  )
  const select = $('devices'),
    id = select.value
  select.replaceChildren(
    new Option('Default camera', ''),
    ...items
      .filter((d) => d.deviceId)
      .map((d, i) => new Option(d.label || 'Camera ' + (i + 1), d.deviceId)),
  )
  select.value = id
}
$('settings').onclick = () => {
  dialog.showModal()
  devices().catch((e) => notify(e.message))
}
$('close').onclick = () => dialog.close()
$('devices').onchange = () => {
  if (live) {
    stop()
    start()
  }
}
function stop() {
  live = false
  video.cancelVideoFrameCallback(frameId)
  obs.setLive(false)
  output.stop()
  tracking.stop()
  video.srcObject?.getTracks().forEach((t) => t.stop())
  video.srcObject = null
  refresh()
}
function cropCamera(context) {
  const w = video.videoWidth,
    h = video.videoHeight,
    k = Math.max(1280 / w, 720 / h)
  context.drawImage(video, (1280 - w * k) / 2, (720 - h * k) / 2, w * k, h * k)
}
// Browsers may suspend animation callbacks when a video call has focus.
setInterval(() => {
  if (document.hidden && live && tracking.ready() && video.readyState >= 2) submitFrame()
}, 33)
function frame() {
  if (!live) return
  frameId = video.requestVideoFrameCallback(frame)
  if (tracking.ready()) submitFrame()
}
function submitFrame() {
  cropCamera(capture)
  tracking.submit(pending, performance.now())
}
async function start() {
  $('start').disabled = true
  try {
    const id = $('devices').value
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: id ? { exact: id } : undefined,
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
      audio: false,
    })
    video.srcObject.getVideoTracks()[0].onended = stop
    if (video.srcObject.getVideoTracks()[0].label.startsWith('Mascot'))
      throw Error('Select a physical webcam in settings')
    await video.play()
    live = true
    obs.setLive(!editing)
    tracking.start()
    frame()
    refresh()
  } catch (e) {
    stop()
    notify('Camera unavailable · ' + e.message)
  } finally {
    $('start').disabled = false
  }
}
$('start').onclick = () => (live ? stop() : start())
$('output').onclick = () => {
  if (!live) return notify('Start the camera before enabling virtual output.')
  output.toggle()
}
let count = 0,
  last = 0
function render(now) {
  if (dirty) {
    const stream = live && !editing && output.ready(now)
    const active = view.draw(s, live, editing, turn, stream, stream && obs.transparent)
    if (stream) output.send(now)
    $('status').textContent = editing
      ? 'Placement'
      : live
        ? !s.floating && view.bodyTracked && active !== 'Tracking'
          ? 'Body tracking'
          : active
        : 'Preview'
    $('status').classList.toggle('on', live && !editing && active === 'Tracking')
    dirty = false
    count++
  }
  if (now - last > 1000) {
    $('stats').textContent = live
      ? (view.software ? '360p software · ' : '720p · ') +
        Math.round((count * 1000) / (now - last)) +
        ' fps · ' +
        tracking.stats()
      : '1280 × 720 · 30 fps target'
    count = 0
    last = now
  }
}
function tick(now) {
  render(now)
  requestAnimationFrame(tick)
}
requestAnimationFrame(tick)
