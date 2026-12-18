import { motion } from './motion'
import { avatar } from './avatar'
import { skeleton } from './skeleton'
import { fitSilhouette } from './fit'
import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import fragmentShader from './composite.glsl?raw'
const W = 1280,
  H = 720,
  A = W / H
const vec = (x = 0, y = 0) => new T.Vector2(x, y)
export function stage(canvas) {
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
  // On software renderers, upscale only the final composited image.
  const reduced = software ? new T.WebGLRenderTarget(w, h, { depthBuffer: false }) : null
  const output = new T.WebGLRenderTarget(W, H, { depthBuffer: false })
  const coat = avatar()
  let rig = skeleton()
  const rest = skeleton()
  const bodyTarget = new T.WebGLRenderTarget(w, h, {
    samples: software ? 0 : 4,
    depthTexture: new T.DepthTexture(w, h),
  })
  scene.add(coat.group)
  let pose = motion()
  const u = {}
  for (const [k, v] of Object.entries({
    surface: surface.texture,
    depthMap: surface.depthTexture,
    bodyColor: bodyTarget.texture,
    bodyDepth: bodyTarget.depthTexture,
    picture: null,
    fit: new T.Vector3(0.5, 0.52, 0.29),
    toLocal: new T.Matrix4(),
    pictureScale: vec(1, 1),
    fill: new T.Color(),
    expression: new T.Vector4(1, 1, 0, 0),
    gaze: 0,
    brows: new T.Vector4(),
    emotion: new T.Vector4(),
    articulation: new T.Vector4(),
    detail: vec(),
    showBrows: true,
    features: true,
    cutout: false,
    humanoid: false,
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
  function image(img) {
    u.picture.value?.dispose()
    u.picture.value = new T.Texture(img)
    u.picture.value.needsUpdate = true
    const ratio = img.width / img.height / A
    u.pictureScale.value.set(Math.min(1, 1 / ratio), Math.min(1, ratio))
  }
  function draw(s, live, editing, turn, stream, cutout = false) {
    const target = live && !editing ? surface : preview || surface
    const low = target === surface && reduced
    u.surface.value = target.texture
    u.depthMap.value = target.depthTexture
    const tracked = live && !editing && pose.seen
    const f = u.fit.value
    if (tracked) {
      f.copy(pose.center)
      root.quaternion.copy(pose.rotation)
    } else {
      f.set(0.5, 0.525, 0.292)
      root.rotation.set(0, turn, 0)
    }
    const vrm = pivot.children[0]?.performer
    u.humanoid.value = !!vrm
    const full = !s.floating && !editing && !vrm
    if (full) {
      const actor = live ? rig : rest
      const zoom = 2.5 * s.deskZoom
      const unit = 0.208 * zoom
      const anchor = coat.update(actor, s.jacket)
      coat.group.position.copy(actor.offset).multiplyScalar(unit)
      coat.group.position.y += -0.08 - (zoom - 1) * 0.94
      coat.group.scale.setScalar(unit)
      anchor.multiplyScalar(unit).add(coat.group.position)
      f.set(0.5 + anchor.x / (2 * A), 0.5 - anchor.y * 0.5, unit * 0.5)
      root.position.z = anchor.z
    }
    if (!editing) {
      f.z *= s.scale
      f.x += (s.x * f.z) / A
      f.y += s.y * f.z
    }
    root.position.set((f.x - 0.5) * 2 * A, 1 - f.y * 2, full ? root.position.z : 0)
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
    vrm?.update(
      live && !s.floating ? rig : rest,
      tracked ? pose : null,
      s,
      root,
      pivot,
      f,
      root.quaternion.clone(),
    )
    u.cutout.value = cutout
    u.features.value = !vrm && (!live || pose.features)
    const c = pose.blend.values
    u.showBrows.value = s.showBrows
    if (tracked) {
      u.expression.value.set(
        Math.min(c.right.open, pose.expression[0] * 1.24),
        Math.min(c.left.open, pose.expression[1] * 1.24),
        Math.max(c.open, pose.expression[2] * 0.8),
        c.stretch,
      )
      u.brows.value.set(c.right.inner, c.right.outer, c.left.inner, c.left.outer)
      u.emotion.value.set(c.right.smile, c.left.smile, c.right.frown, c.left.frown)
      u.articulation.value.set(c.round, c.shift, c.press, c.upper)
      u.detail.value.set(c.gazeY, c.puff)
    } else {
      u.expression.value.set(1, 1, 0, 0)
      u.brows.value.setScalar(0)
      u.emotion.value.set(0.3, 0.3, 0, 0)
      u.articulation.value.setScalar(0)
      u.detail.value.setScalar(0)
    }
    u.gaze.value = tracked ? pose.expression[4] : 0
    u.floating.value = s.floating || editing
    coat.group.visible = false
    u.editing.value = editing
    u.mirror.value = live && !editing && s.mirror
    u.backdrop.value = s.backdrop
    u.fill.value.set(s.color).convertLinearToSRGB()
    key.intensity = s.light
    gl.setRenderTarget(target)
    gl.setClearColor(0, 0)
    gl.clear()
    gl.render(scene, camera)
    if (full) {
      coat.group.visible = true
      root.visible = false
      gl.setRenderTarget(bodyTarget)
      gl.clear()
      gl.render(scene, camera)
      root.visible = true
      coat.group.visible = false
    }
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
    return pose.status
  }
  function autoFit({ pitch = 0, yaw = 0, roll = 0 } = {}) {
    // Render to a small offscreen buffer only once per import.
    const target = new T.WebGLRenderTarget(256, 144)
    const pixels = new Uint8Array(256 * 144 * 4)
    coat.group.visible = false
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
    track({ face, time }) {
      pose.update(face, time)
    },
    image,
    skeleton(data) {
      rig.update(data)
      if (rig.ready) pose.profile(data)
    },
    hands(data) {
      rig.hands(data)
    },
    calibrate() {
      rig.calibrate()
      if (!pose.features) return false
      pose.blend.calibrate()
      return true
    },
    get bodyTracked() {
      return rig.ready
    },
    reset() {
      rig = skeleton()
      pose = motion()
    },
    mask({ body, time }) {
      pose.body(body, time)
    },
    read: (buf) => gl.readRenderTargetPixelsAsync(output, 0, 0, W, H, buf),
  }
}
