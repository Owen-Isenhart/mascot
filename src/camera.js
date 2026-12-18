import { faceRegion } from './region.js'
import Worker from './vision.worker?worker'
// Each detector owns one frame at a time. Skipping work beats accumulating latency.
const rates = { face: 0, mask: 200, pose: 32, hands: 48 }
export function tracker(view, notify, onFrame) {
  const workers = new Map()
  let crop = null,
    poseTime = 0
  let running = false,
    full = false,
    detail = true,
    missing = true
  function sync() {
    for (const kind in rates) {
      const needed =
        running && (kind === 'face' || kind === 'mask' || (full && (kind !== 'hands' || detail)))
      if (!needed) {
        workers.get(kind)?.terminate()
        workers.delete(kind)
        continue
      }
      if (workers.has(kind)) continue
      const w = new Worker()
      workers.set(kind, w)
      w.last = -Infinity
      function fail(error) {
        notify(kind + ' tracking: ' + error)
        w.failed = true
        w.terminate()
      }
      w.onerror = (e) => fail(e.message)
      w.onmessage = ({ data }) => {
        if (workers.get(kind) !== w) return
        if (data.error) return fail(data.error)
        w.ready = true
        if (data.ready) return
        w.latency = performance.now() - data.time
        if (kind === 'face') {
          if (data.face && w.crop) {
            data.face.x = w.crop.x + data.face.x * w.crop.size
            data.face.y = w.crop.y + data.face.y * w.crop.size
            data.face.radius *= w.crop.size
          }
          missing = !data.face
          view.track(data)
        }
        if (kind === 'mask') {
          view.mask(data)
          return
        }
        if (kind === 'pose') {
          view.skeleton(data)
          crop = view.bodyTracked ? faceRegion(data.screen) : null
          poseTime = data.time
        }
        if (kind === 'hands') {
          w.count = data.hands.length
          view.hands(data)
        }
        onFrame()
      }
      w.postMessage({ init: kind, gpu: !view.software })
    }
  }
  function due(kind, w, time) {
    const interval = kind === 'mask' && missing ? 46 : rates[kind]
    return w.ready && !w.failed && time - w.last >= interval
  }
  return {
    configure(body, hands) {
      if (full !== body || detail !== hands) {
        full = body
        detail = hands
        sync()
      }
    },
    start() {
      running = true
      sync()
    },
    stop() {
      crop = null
      running = false
      missing = true
      sync()
      view.reset()
    },
    ready() {
      const time = performance.now()
      for (const [kind, w] of workers) if (due(kind, w, time)) return true
      return false
    },
    submit(source, time) {
      for (const [kind, w] of workers) {
        if (!due(kind, w, time)) continue
        w.ready = false
        w.last = time
        w.crop = kind === 'face' && full && time - poseTime < 500 ? crop : null
        const roi = w.crop
          ? [
              Math.round(w.crop.x * source.width),
              Math.round(w.crop.y * source.height),
              Math.round(w.crop.size * source.width),
              Math.round(w.crop.size * source.height),
            ]
          : []
        const width = kind === 'mask' ? 320 : w.crop ? 512 : 640
        createImageBitmap(source, ...roi, {
          resizeWidth: width,
          resizeHeight: (width * 9) / 16,
          resizeQuality: 'low',
        })
          .then((frame) => {
            if (workers.get(kind) !== w) return frame.close()
            w.postMessage({ time, frame }, [frame])
          })
          .catch((e) => {
            notify(e.message)
            w.ready = true
          })
      }
    },
    stats: () =>
      Array.from(
        workers,
        ([k, w]) =>
          k +
          ' ' +
          (w.failed
            ? 'unavailable'
            : w.latency
              ? Math.round(w.latency) + ' ms' + (k === 'hands' ? ' (' + w.count + ' found)' : '')
              : '…'),
      ).join(' · '),
  }
}
export function bridge(view, button, notify, obs) {
  let socket,
    waiting = false,
    reading = false,
    last = 0
  const pixels = new Uint8Array(1280 * 720 * 4)
  function toggle() {
    if (socket) return socket.close()
    const ws = (socket = new WebSocket('ws://' + location.host + '/camera/v2'))
    ws.onopen = () => {
      button.classList.add('on')
      button.setAttribute('aria-pressed', 'true')
    }
    ws.onmessage = () => {
      waiting = false
    }
    ws.onclose = (e) => {
      socket = null
      waiting = false
      button.classList.remove('on')
      button.setAttribute('aria-pressed', 'false')
      if (e.reason || e.code === 1006) notify(e.reason || 'Virtual camera disconnected')
    }
  }
  function ready(now) {
    return (obs.ready() || (socket?.readyState === 1 && !waiting)) && !reading && now - last >= 24
  }
  async function send(now) {
    last = now
    reading = true
    const target = socket,
      receiver = obs.ready() ? obs.socket : null
    try {
      await view.read(pixels)
      if (receiver) obs.send(receiver, pixels)
      if (target && target === socket && target.readyState === 1 && !waiting) {
        waiting = true
        target.send(pixels)
      }
    } catch (e) {
      notify(e.message)
      target?.close()
    } finally {
      reading = false
    }
  }
  return { toggle, send, ready, stop: () => socket?.close() }
}
