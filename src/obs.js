export function obsControls(notify) {
  const $ = (id) => document.getElementById(id)
  const key = localStorage.getItem('obs-key') || crypto.randomUUID()
  localStorage.setItem('obs-key', key)
  const url = location.origin + '/obs.html#' + key
  $('link').value = url
  let enabled = false,
    live = false,
    socket = null,
    retry,
    viewers = 0,
    pending = false
  function status() {
    $('obs').classList.toggle('on', !!viewers)
    $('obsStatus').textContent = !enabled
      ? 'Output off'
      : !live
        ? 'Waiting for camera'
        : viewers
          ? 'Source connected'
          : socket?.readyState === 1
            ? 'Waiting for OBS'
            : 'Connecting…'
  }
  function sync() {
    clearTimeout(retry)
    if (!live || !enabled) {
      socket?.close()
      socket = null
      viewers = 0
      pending = false
    } else if (!socket) {
      const ws = (socket = new WebSocket('ws://' + location.host + '/obs/publish/' + key))
      ws.onmessage = ({ data }) => {
        if (ws !== socket) return
        if (data === 'ok') pending = false
        else {
          viewers = Number(data)
          status()
        }
      }
      ws.onclose = (e) => {
        if (socket !== ws) return
        socket = null
        viewers = 0
        pending = false
        if (e.code === 1013) {
          enabled = false
          $('broadcast').checked = false
          notify(e.reason)
        } else retry = setTimeout(sync, 1200)
        status()
      }
    }
    status()
  }
  $('obs').onclick = () => $('obsDialog').showModal()
  $('obsClose').onclick = () => $('obsDialog').close()
  $('broadcast').onchange = (e) => {
    enabled = e.target.checked
    sync()
  }
  $('copy').onclick = async () => {
    enabled = true
    $('broadcast').checked = true
    sync()
    try {
      await navigator.clipboard.writeText(url)
      $('copy').textContent = 'Copied'
      setTimeout(() => ($('copy').textContent = 'Copy source URL'), 1800)
    } catch {
      $('link').select()
      $('copy').textContent = 'Press Ctrl+C to copy'
    }
  }
  status()
  return {
    setLive(value) {
      live = value
      sync()
    },
    ready: () => socket?.readyState === 1 && viewers > 0 && !pending,
    get transparent() {
      return $('transparent').checked
    },
    get socket() {
      return socket
    },
    send(target, data) {
      if (socket === target && socket?.readyState === 1 && !pending) {
        pending = true
        socket.send(data)
      }
    },
  }
}
