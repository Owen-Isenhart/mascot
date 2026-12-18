import { fitSilhouette } from './fit'
import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import fragmentShader from './composite.glsl?raw'
const W = 1280,
  H = 720,
  A = W / H
const vec = (x = 0, y = 0) => new T.Vector2(x, y)
export function stage(canvas, video) {
  const gl = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  })
  gl.setSize(W, H, false)
  gl.autoClear = false
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-A, A, 1, -1, 0.01, 20)
  camera.position.z = 6
  camera.updateMatrixWorld()
  const env = new RoomEnvironment(),
    pm = new T.PMREMGenerator(gl)
  scene.environment = pm.fromScene(env, 0.04).texture
  scene.environmentIntensity = 0.6
  pm.dispose()
  env.dispose()
  function light(c, i, x, y, z) {
    const l = new T.DirectionalLight(c, i)
    l.position.set(x, y, z)
    scene.add(l)
    return l
  }
  const key = light(0xfff3db, 2.15, -3, 5, 4)
  light(0xfff1e3, 2, 2, 3, -4)
  light(0xd7e5ff, 0.6, 3, 1, 2)
  const root = new T.Group(),
    pivot = new T.Group()
  scene.add(root)
  root.add(pivot)
  const context = gl.getContext()
  const debug = context.getExtension('WEBGL_debug_renderer_info')
  const software =
    debug && /swiftshader|llvmpipe/i.test(context.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  const w = software ? 640 : W,
    h = software ? 360 : H
  const preview = software
    ? new T.WebGLRenderTarget(W, H, { samples: 4, depthTexture: new T.DepthTexture(W, H) })
    : null
  const surface = new T.WebGLRenderTarget(w, h, {
    samples: software ? 0 : 4,
    depthTexture: new T.DepthTexture(w, h),
    minFilter: T.LinearFilter,
  })
  // Store display-referred shading for compositing with camera samples.
  const reduced = software ? new T.WebGLRenderTarget(w, h, { depthBuffer: false }) : null
  const output = new T.WebGLRenderTarget(W, H, { depthBuffer: false })
  const feed = new T.CanvasTexture(video)
  feed.generateMipmaps = false
  feed.minFilter = T.LinearFilter
  const labels = new T.DataTexture(new Uint8Array(320 * 180 * 4), 320, 180)
  labels.magFilter = labels.minFilter = T.LinearFilter
  const u = {}
  for (const [k, v] of Object.entries({
    surface: surface.texture,
    depthMap: surface.depthTexture,
    feed,
    labels,
    picture: null,
    clean: null,
    fit: new T.Vector3(0.5, 0.52, 0.29),
    toLocal: new T.Matrix4(),
    pictureScale: vec(1, 1),
    fill: new T.Color(),
    eyesL: new T.Vector4(),
    eyesR: new T.Vector4(),
    lips: new T.Vector4(),
    roll: 0,
    tracked: false,
    live: false,
    hasMask: false,
    hasPlate: false,
    editing: false,
    mirror: false,
    floating: true,
    showEyes: true,
    showMouth: true,
    softness: 0.46,
    eyeSize: 0.26,
    mouthSize: 0.34,
    backdrop: 0,
    leftPin: vec(),
    rightPin: vec(),
    mouthPin: vec(),
    joinStrength: 1,
  }))
    u[k] = { value: v }
  // Ordered MediaPipe exterior rings. Keep the coordinates in aspect-corrected video space.
  const rings = {
    leftRing: [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
    rightRing: [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382],
    lipRing: [61, 185, 40, 39, 0, 269, 270, 409, 291, 375, 321, 405, 17, 181, 91, 146],
  }
  for (const name in rings) u[name] = { value: new Float32Array(32) }
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader:
        'varying vec2 uv0;void main(){uv0=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader,
    }),
  )
  const copy = new T.Mesh(
    quad.geometry,
    new T.ShaderMaterial({
      uniforms: { tex: { value: output.texture } },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:
        'varying vec2 v;uniform sampler2D tex;void main(){gl_FragColor=texture2D(tex,v);}',
    }),
  )
  let pose = null,
    last = 0,
    rotation = new T.Quaternion()
  function track({ points: p, matrix, time }) {
    if (!p || !matrix) {
      pose = null
      return
    }
    const dt = time - last
    last = time
    const dist = (a, b) => Math.hypot(A * (p[a].x - p[b].x), p[a].y - p[b].y, (p[a].z - p[b].z) * A)
    const target = new T.Quaternion()
      .setFromRotationMatrix(new T.Matrix4().fromArray(matrix))
      .normalize()
    const r = Math.max(dist(234, 454) * 0.665, dist(10, 152) * 0.598)
    const center = new T.Vector3(
      (p[234].x + p[454].x) * 0.5,
      (p[10].y + p[152].y) * 0.5 - 0.13 * r,
      r,
    )
    const k =
      dt > 180 || !pose
        ? 1
        : 1 -
          Math.exp(
            -dt *
              (0.032 +
                Math.min(0.15, center.distanceTo(pose) * 3 + rotation.angleTo(target) * 0.34)),
          )
    if (!pose) pose = center
    pose.lerp(center, k)
    rotation.slerp(target, k)
    for (const [name, indices] of Object.entries(rings)) {
      const ring = u[name].value
      indices.forEach((id, i) => {
        ring[2 * i] = p[id].x * A
        ring[2 * i + 1] = p[id].y
      })
    }
    const roll = Math.atan2(p[263].y - p[33].y, (p[263].x - p[33].x) * A)
    u.roll.value = roll
    function part(name, a, b, c, d, w, h) {
      const width = Math.max(0.001, Math.hypot((p[a].x - p[b].x) * A, p[a].y - p[b].y))
      u[name].value.set(
        (p[a].x + p[b].x) * 0.5,
        (p[c].y + p[d].y) * 0.5,
        w * width,
        Math.max(width * h, dist(c, d) * 0.76),
      )
    }
    part('eyesL', 33, 133, 159, 145, 0.84, 0.51)
    part('eyesR', 362, 263, 386, 374, 0.84, 0.51)
    part('lips', 61, 291, 0, 17, 0.77, 0.47)
  }
  function image(name, img) {
    u[name].value?.dispose()
    u[name].value = img ? new T.Texture(img) : null
    if (img) u[name].value.needsUpdate = true
    if (name === 'clean') u.hasPlate.value = !!img
    if (name === 'picture' && img) {
      const ratio = img.width / img.height / A
      u.pictureScale.value.set(Math.min(1, 1 / ratio), Math.min(1, ratio))
    }
  }
  function draw(s, live, editing, turn, stream) {
    const target = live && !editing ? surface : preview || surface
    const low = target === surface && reduced
    u.surface.value = target.texture
    u.depthMap.value = target.depthTexture
    if (live) feed.needsUpdate = true
    const tracked = !!(live && !editing && pose)
    const f = u.fit.value
    if (tracked) {
      f.copy(pose)
      root.quaternion.copy(rotation)
    } else {
      f.set(0.5, 0.525, 0.292)
      root.rotation.set(0, turn, 0)
    }
    if (!editing) {
      f.z *= s.scale
      f.x += (s.x * f.z) / A
      f.y += s.y * f.z
    }
    root.position.set((f.x - 0.5) * 2 * A, 1 - f.y * 2, 0)
    root.scale.setScalar(2 * f.z)
    pivot.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ')
    root.updateMatrixWorld()
    u.toLocal.value
      .copy(root.matrixWorld)
      .invert()
      .multiply(camera.matrixWorld)
      .multiply(camera.projectionMatrixInverse)
    for (const name of [
      'eyeSize',
      'mouthSize',
      'softness',
      'joinStrength',
      'showEyes',
      'showMouth',
    ])
      u[name].value = s[name]
    for (const name of ['leftPin', 'rightPin', 'mouthPin']) u[name].value.fromArray(s[name])
    u.live.value = live && !editing
    u.tracked.value = tracked
    u.floating.value = s.floating
    u.editing.value = editing
    u.mirror.value = live && !editing && s.mirror
    u.backdrop.value = s.backdrop
    u.fill.value.set(s.color).convertLinearToSRGB()
    key.intensity = s.light
    gl.setRenderTarget(target)
    gl.setClearColor(0, 0)
    gl.clear()
    if (tracked || !u.live.value) gl.render(scene, camera)
    gl.setRenderTarget(low || (stream ? output : null))
    gl.render(quad, camera)
    if (low) {
      copy.material.uniforms.tex.value = reduced.texture
      gl.setRenderTarget(stream ? output : null)
      gl.render(copy, camera)
      copy.material.uniforms.tex.value = output.texture
    }
    if (stream) {
      gl.setRenderTarget(null)
      gl.render(copy, camera)
    }
    return tracked
  }
  function autoFit({ pitch = 0, yaw = 0, roll = 0 } = {}) {
    // Render to a small offscreen buffer only once per import.
    const target = new T.WebGLRenderTarget(256, 144)
    const pixels = new Uint8Array(256 * 144 * 4)
    root.position.set(0, -0.05, 0)
    root.scale.setScalar(0.584)
    root.rotation.set(0, 0, 0)
    pivot.rotation.set(pitch, yaw, roll, 'YXZ')
    gl.setRenderTarget(target)
    gl.clear()
    gl.render(scene, camera)
    gl.readRenderTargetPixels(target, 0, 0, 256, 144, pixels)
    gl.setRenderTarget(null)
    target.dispose()
    return fitSilhouette(pixels, 256, 144)
  }
  return {
    pivot,
    software,
    autoFit,
    draw,
    track,
    image,
    reset() {
      pose = null
      u.hasMask.value = false
      image('clean', null)
    },
    mask({ mask, width, height }) {
      if (labels.image.width !== width || labels.image.height !== height) labels.dispose()
      labels.image = { data: mask, width, height }
      labels.needsUpdate = true
      u.hasMask.value = true
    },
    read: (buf) => gl.readRenderTargetPixelsAsync(output, 0, 0, W, H, buf),
  }
}
