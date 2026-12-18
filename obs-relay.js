// In-memory, localhost only. One frame in flight per viewer, no replay buffer.
export function relay() {
  const rooms = new Map()
  return function connect(socket, role, key) {
    const room = rooms.get(key) || { viewers: new Set(), studio: null }
    rooms.set(key, room)
    const count = () => room.studio?.send(String(room.viewers.size))
    const cleanup = () => {
      if (!room.viewers.size && !room.studio) rooms.delete(key)
    }
    socket.on('error', () => socket.terminate())
    if (role === 'watch') {
      room.viewers.add(socket)
      count()
      socket.on('message', (data, binary) => {
        if (binary || data.toString() !== 'ok') return socket.terminate()
        socket.pending = false
      })
      socket.on('close', () => {
        room.viewers.delete(socket)
        count()
        cleanup()
      })
      return
    }
    if (room.studio) return socket.close(1013, 'OBS is already connected to another studio tab')
    room.studio = socket
    count()
    socket.on('message', (data, binary) => {
      if (!binary || data.length !== 1280 * 720 * 4) return socket.terminate()
      for (const viewer of room.viewers) {
        if (viewer.pending || viewer.readyState !== 1 || viewer.bufferedAmount) continue
        viewer.pending = true
        viewer.send(data)
      }
      socket.send('ok')
    })
    socket.on('close', () => {
      room.studio = null
      for (const viewer of room.viewers) viewer.send('clear')
      cleanup()
    })
  }
}
