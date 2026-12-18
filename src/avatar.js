import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
const down = new T.Vector3(0, -1, 0)
const vec = (...args) => new T.Vector3(...args)

// The procedural suit and imported humanoids consume the same tracked skeleton.
// Limb geometry is modeled along -Y, with the joint pivot at the proximal end.
export function avatar() {
  const group = new T.Group()
  const cloth = (color) => new T.MeshStandardMaterial({ color, roughness: 0.79 })
  const fabric = cloth(0x424958),
    rib = cloth(0x252831),
    shell = cloth(0x343643),
    cream = cloth(0xf9f4e5),
    rubber = cloth(0x191b24)
  const accent = new T.MeshStandardMaterial({ color: 0xcaf78c, roughness: 0.41 })
  const unit = new T.SphereGeometry(1, 24, 16)
  function part(parent, geo, mat, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  function node(parent, x = 0, y = 0, z = 0) {
    const g = new T.Group()
    parent.add(g)
    g.position.set(x, y, z)
    return g
  }
  function ball(parent, mat, x, y, z, w, h, d) {
    const mesh = part(parent, unit, mat, x, y, z)
    mesh.scale.set(w, h, d)
    return mesh
  }
  function box(parent, mat, x, y, z, w, h, d, r = 0.04) {
    return part(parent, new RoundedBoxGeometry(w, h, d, 3, r), mat, x, y, z)
  }
  function tube(parent, mat, y, top, bottom, length, depth = 1) {
    const mesh = part(parent, new T.CylinderGeometry(top, bottom, length, 32), mat, 0, y, 0)
    mesh.scale.z = depth
    return mesh
  }
  const hips = node(group),
    chest = node(group)
  ball(hips, rib, 0, 0.02, 0, 1, 0.47, 0.59)
  // Tailored cross sections keep the silhouette smooth under shoulder rotation.
  const profile = [
    [0, 0.82],
    [0.06, 1],
    [0.32, 1.06],
    [0.51, 1.11],
    [1.05, 1.05],
    [1.68, 1.14],
    [1.99, 1.16],
    [2.13, 1.04],
    [2.27, 0.75],
    [2.33, 0.46],
  ]
  const torso = part(
    chest,
    new T.LatheGeometry(
      profile.map(([y, r]) => new T.Vector2(r, y)),
      64,
    ),
    fabric,
  )
  torso.scale.z = 0.605
  tube(chest, rib, 0.15, 1.036, 0.99, 0.24, 0.62)
  tube(chest, rib, 2.38, 0.45, 0.56, 0.5, 0.94)
  tube(chest, accent, 2.46, 0.48, 0.49, 0.055, 0.95)
  ball(chest, fabric, 0, 2.19, -0.28, 0.92, 0.4, 0.58)
  const zip = profile.slice(1, -1).map(([y, r]) => vec(0, y, r * 0.605 + 0.018))
  part(chest, new T.TubeGeometry(new T.CatmullRomCurve3(zip), 40, 0.024, 8), rib)
  box(chest, accent, 0, 1.92, 0.73, 0.075, 0.18, 0.055, 0.022)
  box(chest, shell, 0.52, 1.65, 0.617, 0.47, 0.24, 0.074).rotation.y = 0.32
  for (let i = 0; i < 3; i++)
    box(
      chest,
      accent,
      0.43 + i * 0.09,
      1.65,
      0.677 - i * 0.025,
      0.045,
      0.112,
      0.038,
      0.012,
    ).rotation.z = -0.23
  for (const s of [-1, 1]) {
    const pocket = box(chest, rib, s * 0.64, 0.75, 0.541, 0.098, 0.56, 0.055)
    pocket.rotation.set(0, s * 0.37, -s * 0.45)
  }
  function segment(mat, r, R, l) {
    const g = node(group)
    ball(g, mat, 0, 0, 0, r, r, r)
    tube(g, mat, -l * 0.5, r, R, l)
    ball(g, mat, 0, -l, 0, R, R, R)
    return g
  }
  const digitsLength = [0.29, 0.37, 0.41, 0.37, 0.3]
  const handGeo = new T.CapsuleGeometry(1, 1, 5, 10)
  function side(sign) {
    const upper = segment(fabric, 0.365, 0.31, 1.24),
      lower = segment(fabric, 0.32, 0.255, 1.13)
    tube(upper, rib, -0.52, 0.356, 0.349, 0.13)
    tube(upper, accent, -0.42, 0.36, 0.356, 0.045)
    tube(lower, rib, -1.065, 0.29, 0.268, 0.25)
    tube(lower, accent, -0.91, 0.292, 0.29, 0.056)
    const thigh = segment(shell, 0.416, 0.33, 1.8),
      calf = segment(shell, 0.34, 0.259, 1.64)
    box(thigh, rib, sign * 0.37, -0.81, 0.03, 0.15, 0.72, 0.51, 0.065)
    box(thigh, fabric, sign * 0.413, -0.61, 0.03, 0.125, 0.18, 0.51)
    tube(calf, rib, -1.39, 0.29, 0.285, 0.28)
    const shoe = node(group)
    box(shoe, cream, 0, -0.07, 0.168, 0.68, 0.54, 1.08, 0.234)
    box(shoe, rubber, 0, -0.31, 0.167, 0.709, 0.19, 1.14, 0.08)
    box(shoe, accent, sign * 0.316, -0.09, 0.13, 0.068, 0.105, 0.51)
    for (let k = 0; k < 3; k++)
      box(shoe, shell, 0, 0.177 - k * 0.032, 0.26 + k * 0.09, 0.345, 0.043, 0.052, 0.019)
    const palm = node(group)
    ball(palm, cream, 0, -0.183, 0, 0.236, 0.305, 0.145)
    const fingers = digitsLength.map(() =>
      Array.from({ length: 3 }, () => part(group, handGeo, cream)),
    )
    function place(obj, start, dir, len) {
      obj.position.copy(start)
      obj.quaternion.setFromUnitVectors(down, dir)
      return start.clone().addScaledVector(dir, len)
    }
    return (rig, i, shoulder) => {
      const a = rig.arms[i]
      const elbow = place(upper, shoulder, a.upperArm, 1.24)
      const wrist = place(lower, elbow, a.lowerArm, 1.13)
      const knee = place(thigh, vec(sign * 0.49, 0, 0).applyQuaternion(rig.hips), a.upperLeg, 1.8)
      const ankle = place(calf, knee, a.lowerLeg, 1.64)
      shoe.position.copy(ankle)
      shoe.rotation.set(
        T.MathUtils.clamp(-a.foot.y, -0.55, 0.55),
        Math.atan2(a.foot.x, a.foot.z),
        0,
      )
      palm.position.copy(wrist)
      const detailed = a.confirmed && rig.time - a.handTime < a.handHold
      if (detailed) palm.quaternion.copy(a.palm)
      else palm.quaternion.setFromUnitVectors(down, a.hand)
      for (let f = 0; f < 5; f++) {
        const start = vec(
          sign * (f === 0 ? 0.172 : 0.156 - (f - 1) * 0.105),
          f === 0 ? -0.13 : -0.39,
          f === 0 ? 0.076 : 0,
        )
          .applyQuaternion(palm.quaternion)
          .add(wrist)
        for (let j = 0; j < 3; j++) {
          const d = detailed
            ? a.fingers[f][j]
            : vec(f === 0 ? sign * 0.62 : sign * (2.5 - f) * 0.082, -1, 0.13 * j)
                .normalize()
                .applyQuaternion(palm.quaternion)
          const length = digitsLength[f] * [0.45, 0.31, 0.24][j]
          const bone = fingers[f][j],
            r = (f === 0 ? 0.074 : 0.056) - j * 0.005
          bone.position.copy(start).addScaledVector(d, length / 2)
          bone.quaternion.setFromUnitVectors(down, d)
          bone.scale.set(r, (length + 0.076) / 3, r)
          start.addScaledVector(d, length)
        }
      }
    }
  }
  const sides = [side(1), side(-1)]
  function update(rig, color) {
    fabric.color.set(color)
    chest.quaternion.copy(rig.chest)
    hips.quaternion.copy(rig.hips)
    sides.forEach((apply, i) =>
      apply(rig, i, vec(i ? -1.09 : 1.09, 1.886, 0).applyQuaternion(rig.chest)),
    )
    return vec(0, 3.25, 0.045).applyQuaternion(rig.chest)
  }
  return { group, update }
}
