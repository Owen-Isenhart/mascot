import { relay } from './obs-relay.js'
import { build, createServer, preview } from 'vite'
import { WebSocketServer } from 'ws'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
const port = 5173
const config = {
  host: '127.0.0.1',
  port,
  strictPort: true,
  cors: false,
  headers: { 'Cache-Control': 'no-store' },
}
const dev = process.argv.includes('--dev')
// An existing checkout may still contain the webcam-compositing build.
if (
  !dev &&
  (!existsSync('dist/index.html') ||
    !readFileSync('dist/index.html', 'utf8').includes('id="bodyOptions"') ||
    !existsSync('dist/obs.html'))
)
  await build()
const app = dev ? await createServer({ server: config }) : await preview({ preview: config })
const sockets = new WebSocketServer({
  noServer: true,
  maxPayload: 1280 * 720 * 4,
  perMessageDeflate: false,
})
const connect = relay()
let producer
app.httpServer.on('upgrade', (req, socket, head) => {
  const obs = /^\/obs\/(watch|publish)\/([0-9a-f-]{36})$/.exec(req.url)
  if (req.url === '/camera') return socket.destroy()
  if (!obs && req.url !== '/camera/v2') return
  if (req.headers.origin !== 'http://127.0.0.1:' + port || req.headers.host !== '127.0.0.1:' + port)
    return socket.destroy()
  sockets.handleUpgrade(req, socket, head, (ws) =>
    obs ? connect(ws, obs[1], obs[2]) : sockets.emit('connection', ws),
  )
})
sockets.on('connection', (ws) => {
  if (producer) return ws.close(1013, 'Virtual camera already in use')
  const device = process.env.MASCOT_DEVICE || '/dev/video10'
  try {
    if (
      !/^\/dev\/video\d+$/.test(device) ||
      !realpathSync('/sys/class/video4linux/' + device.slice(5)).includes(
        '/virtual/video4linux/',
      ) ||
      !readFileSync('/sys/class/video4linux/' + device.slice(5) + '/name', 'utf8').startsWith(
        'Mascot',
      )
    )
      throw Error()
  } catch {
    return ws.close(1011, 'Create the Mascot loopback device first (see README).')
  }
  const ff = (producer = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      '1280x720',
      '-framerate',
      '30',
      '-i',
      'pipe:0',
      '-vf',
      'vflip,format=yuv420p',
      '-threads',
      '2',
      '-f',
      'v4l2',
      device,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  ))
  ff.on('error', () => ws.close(1011, 'Install FFmpeg to use virtual output'))
  ff.stdin.on('error', () => ws.close(1011, 'Camera write failed'))
  ff.on('close', () => {
    producer = null
    ws.close(1011, 'Check loopback permissions and FFmpeg logs')
  })
  ws.on('error', () => ws.terminate())
  ws.on('close', () => ff.stdin.end())
  let busy = false
  ws.on('message', (frame, binary) => {
    if (!binary || frame.length !== 1280 * 720 * 4 || busy) return ws.terminate()
    busy = true
    ff.stdin.write(frame, (err) => {
      busy = false
      if (!err) ws.send('ok')
    })
  })
})
if (dev) await app.listen()
app.printUrls()
