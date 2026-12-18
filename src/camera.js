import Worker from './vision.worker?worker'
export function tracker(view, notify, onFrame) {
  const workers = []
  let generation = 0
  function start() {
    for (const init of ['face', 'mask']) {
      const w = new Worker()
      workers.push(w)
      w.kind = init
      w.onerror = (e) => {
        notify('Tracking worker failed: ' + e.message)
        w.terminate()
        w.failed = true
      }
      w.onmessage = ({ data }) => {
        if (data.error) {
          notify(init + ' tracking: ' + data.error)
          w.failed = true
          return
        }
        if (!data.ready) {
          if (data.body) view.mask(data)
          else {
            view.track(data)
            onFrame()
          }
          w.latency = performance.now() - data.time
        }
        w.ready = true
      }
      w.postMessage({ init, gpu: !view.software })
    }
  }
  function submit(source, time) {
    for (const w of workers) {
      if (w.failed || !w.ready) continue
      w.ready = false
      const id = generation
      createImageBitmap(source, {
        resizeWidth: w.kind === 'face' ? 640 : 320,
        resizeHeight: w.kind === 'face' ? 360 : 180,
        resizeQuality: 'low',
      })
        .then((frame) => {
          if (id !== generation) return frame.close()
          w.postMessage({ time, frame }, [frame])
        })
        .catch((e) => {
          notify(e.message)
          w.ready = true
        })
    }
  }
  return {
    start,
    submit,
    ready: () => workers[0]?.ready,
    stop() {
      generation++
      for (const w of workers.splice(0)) w.terminate()
      view.reset()
    },
    stats: () =>
      workers
        .map((w) => w.kind + ' ' + (w.latency ? Math.round(w.latency) + ' ms' : '…'))
        .join(' · '),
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
