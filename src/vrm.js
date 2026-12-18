import { VRMLoaderPlugin } from '@pixiv/three-vrm'
import { Vector3, Group, Quaternion, MathUtils } from 'three'
import { sides, digits, frame } from './skeleton.js'

const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const clamp = (v) => MathUtils.clamp(v, 0, 1)
export async function humanoid(loader, bytes) {
  const gltf = await loader.register((parser) => new VRMLoaderPlugin(parser)).parseAsync(bytes, '')
  const vrm = gltf.userData.vrm
  if (!vrm || vrm.meta.metaVersion !== '1') throw Error('Please export this humanoid as VRM 1.0.')
  const outer = new Group()
  outer.add(vrm.scene)
  vrm.scene.traverse((node) => {
    if (node.isLight || node.isCamera) node.visible = false
    if (node.isMesh) node.frustumCulled = false
  })
  const bones = vrm.humanoid.normalizedHumanBones
  const get = (name) => bones[name]?.node
  const point = (name) => get(name).getWorldPosition(vec())
  const head = point('head'),
    foot = point('leftFoot')
  const height = head.y - foot.y
  if (!Number.isFinite(height) || height <= 0) throw Error('Invalid humanoid proportions')
  const radius = height * 0.112
  const origin = vec(head.x, foot.y + height * 0.54, head.z)
  const bind = new Map()
  function axis(name, child, fallback) {
    if (!bind.has(name)) {
      const dir = get(name) && get(child) ? point(child).sub(point(name)).normalize() : fallback
      bind.set(name, dir.lengthSq() > 0.5 ? dir : fallback)
    }
    return bind.get(name)
  }
  const chains = []
  for (const [i, side] of sides.entries()) {
    const x = i ? -1 : 1
    const segments = []
    for (const [name, child, dir] of [
      ['UpperArm', 'LowerArm', vec(x)],
      ['LowerArm', 'Hand', vec(x)],
      ['Hand', 'MiddleProximal', vec(x)],
      ['UpperLeg', 'LowerLeg', vec(0, -1)],
      ['LowerLeg', 'Foot', vec(0, -1)],
      ['Foot', 'Toes', vec(0, 0, 1)],
    ]) {
      segments.push([
        side + name,
        axis(side + name, side + child, dir),
        name[0].toLowerCase() + name.slice(1),
      ])
    }
    const fingers = []
    for (const [f, digit] of digits.entries()) {
      const joints = f
        ? ['Proximal', 'Intermediate', 'Distal']
        : ['Metacarpal', 'Proximal', 'Distal']
      for (let j = 0; j < 3; j++) {
        const name = side + digit + joints[j]
        if (get(name)) fingers.push([name, axis(name, side + digit + joints[j + 1], vec(x)), f, j])
      }
    }
    // Use both palm axes to preserve pronation. A wrist direction alone
    // cannot distinguish the back of the hand from an open palm.
    const hasPalm = ['IndexProximal', 'MiddleProximal', 'LittleProximal'].every((name) =>
      get(side + name),
    )
    const palm = hasPalm
      ? frame(
          point(side + 'IndexProximal')
            .sub(point(side + 'LittleProximal'))
            .multiplyScalar(x),
          point(side + 'Hand').sub(point(side + 'MiddleProximal')),
        )?.invert()
      : null
    chains.push({ segments, fingers, palm })
  }
  const inverse = new Quaternion(),
    local = new Vector3()
  function parentInverse(bone) {
    return bone.parent.getWorldQuaternion(inverse).invert()
  }
  function orient(name, q) {
    const bone = get(name)
    if (bone) bone.quaternion.copy(parentInverse(bone)).multiply(q)
  }
  function aim(name, rest, dir) {
    const bone = get(name)
    if (bone)
      bone.quaternion.setFromUnitVectors(
        rest,
        local.copy(dir).applyQuaternion(parentInverse(bone)).normalize(),
      )
  }
  const manager = vrm.expressionManager
  const custom = Object.keys(manager?.customExpressionMap || {})
  function express(s, pose) {
    if (!manager) return
    manager.resetValues()
    if (!pose?.features) return
    const c = pose.blend.values
    const set = (key, val) => {
      if (manager.getExpression(key)) manager.setValue(key, clamp(val))
    }
    if (s.showEyes) {
      if (manager.getExpression('blinkLeft') && manager.getExpression('blinkRight')) {
        set('blinkLeft', 1 - c.left.open)
        set('blinkRight', 1 - c.right.open)
      } else set('blink', 1 - (c.left.open + c.right.open) / 2)
      set('lookUp', -c.gazeY)
      set('lookDown', c.gazeY)
      set('lookLeft', pose.expression[4])
      set('lookRight', -pose.expression[4])
    }
    if (s.showMouth) {
      const open = Math.max(c.open, pose.expression[2] * 0.85)
      set('aa', open * (1 - c.round) * (1 - c.stretch))
      set('oh', open * c.round)
      set('ou', (1 - open) * c.round)
      set('ee', open * c.stretch)
      set('ih', (1 - open) * c.stretch * 0.42)
      set('happy', 0.4 * (c.left.smile + c.right.smile))
      set('sad', 0.4 * (c.left.frown + c.right.frown))
    }
    if (s.showBrows) {
      set('angry', -0.35 * (c.left.inner + c.right.inner))
      set('surprised', 0.35 * (c.left.outer + c.right.outer))
    }
    for (const name of custom) {
      const score = pose.blend.raw[name]
      const enabled = name.startsWith('brow')
        ? s.showBrows
        : name.startsWith('eye')
          ? s.showEyes
          : s.showMouth
      if (enabled && Number.isFinite(score)) set(name, score)
    }
  }
  if (vrm.lookAt) vrm.lookAt.autoUpdate = false
  let last = performance.now(),
    lastMode = null,
    lastScale = 0
  outer.performer = {
    update(rig, pose, s, root, pivot, fit, rotation) {
      // The VRM normalized skeleton uses upright, unscaled T-pose axes.
      root.quaternion.identity()
      pivot.rotation.set(0, 0, 0)
      outer.position.setScalar(0)
      outer.scale.setScalar(1)
      if (s.floating) {
        root.scale.setScalar((fit.z * 2) / radius)
        outer.position.copy(head).multiplyScalar(-1)
        outer.position.y -= radius * 0.37
      } else {
        const zoom = 2.5 * s.deskZoom
        const scale = (1.47 * zoom) / height
        root.scale.setScalar(scale)
        root.position.copy(rig.offset).multiplyScalar(0.208 * zoom)
        root.position.y -= (zoom - 1) * 0.95
        outer.position.copy(origin).multiplyScalar(-1)
      }
      root.updateMatrixWorld(true)
      orient('hips', rig.hips)
      orient('spine', rig.hips.clone().slerp(rig.chest, 0.58))
      orient(get('upperChest') ? 'upperChest' : get('chest') ? 'chest' : 'spine', rig.chest)
      orient('neck', rig.chest.clone().slerp(rotation, 0.32))
      orient('head', rotation)
      chains.forEach(({ segments, fingers, palm }, i) => {
        const limb = rig.arms[i]
        for (const [name, rest, key] of segments) aim(name, rest, limb[key])
        if (palm && limb.confirmed && rig.time - limb.handTime < limb.handHold)
          orient(sides[i] + 'Hand', limb.palm.clone().multiply(palm))
        for (const [name, rest, f, j] of fingers) {
          if (limb.confirmed && rig.time - limb.handTime < limb.handHold)
            aim(name, rest, limb.fingers[f][j])
          else get(name).quaternion.identity()
        }
      })
      express(s, pose)
      const now = performance.now()
      // A mode switch changes framing discontinuously. Reset simulation history
      // so hair and accessories are not launched from the previous framing.
      if (
        lastMode !== s.floating ||
        Math.abs(root.scale.x - lastScale) > lastScale * 0.1 ||
        now - last > 400
      ) {
        vrm.humanoid.update()
        root.updateMatrixWorld(true)
        vrm.springBoneManager?.reset()
      }
      lastMode = s.floating
      lastScale = root.scale.x
      vrm.update(Math.min(0.033, (now - last) / 1000))
      last = now
    },
  }
  return outer
}
