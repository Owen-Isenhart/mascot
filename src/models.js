import * as T from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
const mat = (color, props) => new T.MeshStandardMaterial({ color, roughness: 0.48, ...props })
function ball(parent, color, x, y, z, a, b, c, props) {
  const mesh = new T.Mesh(new T.SphereGeometry(1, 112, 80), mat(color, props))
  mesh.position.set(x, y, z)
  mesh.scale.set(a, b, c)
  parent.add(mesh)
  return mesh
}
function noise() {
  const data = new Uint8Array(512 ** 2)
  let seed = 23
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647
    data[i] = seed % 256
  }
  const tex = new T.DataTexture(data, 512, 512, T.RedFormat)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(2, 1)
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipMapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
function citrus(g) {
  const fruit = ball(g, 0xff7910, 0, 0, 0, 1, 0.92, 1, {
    bumpMap: noise(),
    bumpScale: 0.009,
    roughness: 0.54,
  })
  const p = fruit.geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      r = Math.hypot(p.getX(i), p.getZ(i))
    p.setY(
      i,
      y * (1 - 0.12 * Math.exp(-r * r * 28)) +
        0.009 * Math.sin(9 * Math.atan2(p.getX(i), p.getZ(i))) * Math.exp(-r * r * 6) * r * 4,
    )
  }
  fruit.geometry.computeVertexNormals()
  ball(g, 0x60451d, -0.025, 0.94, 0, 0.048, 0.19, 0.046).rotation.z = 0.24
  for (const side of [1, -1]) {
    const leaf = ball(g, side === 1 ? 0x428233 : 0x78ad38, 0, 1.02, 0, 1, 1, 1, { roughness: 0.44 })
    const pos = leaf.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getX(i) + 1) * 0.5,
        w = pos.getZ(i)
      pos.setXYZ(
        i,
        side * t * (side === 1 ? 0.9 : 0.52) - 0.03,
        t * (side === 1 ? 0.17 : 0.34) +
          0.17 * Math.sin(t * 3.14) +
          0.033 * pos.getY(i) -
          0.15 * Math.abs(w),
        w * 0.32 * (0.65 + Math.sin(t * 3.14) * 0.35) + t * 0.19,
      )
    }
    leaf.geometry.computeVertexNormals()
  }
}
function mushroom(g) {
  ball(g, 0xffe3b1, 0, -0.26, 0, 0.78, 0.82, 0.77)
  ball(g, 0xcc3023, 0, 0.52, 0, 1.14, 0.68, 1.14)
  for (let i = 0; i < 9; i++) {
    let a = (i * 2 * Math.PI) / 9
    ball(g, 0xffead2, Math.sin(a) * 0.96, 0.86, Math.cos(a) * 0.96, 0.145, 0.09, 0.145)
  }
  ball(g, 0xffead2, 0, 1.15, 0.06, 0.27, 0.067, 0.28)
}
function bear(g) {
  for (const side of [-1, 1]) {
    ball(g, 0x8660cd, side * 0.76, 0.73, 0, 0.36, 0.36, 0.23)
    ball(g, 0xe3acff, side * 0.76, 0.73, 0.11, 0.24, 0.24, 0.16)
  }
  ball(g, 0xb199ff, 0, 0, 0, 1, 0.94, 0.91)
}
function chrome(g) {
  ball(g, 0xdbe5ff, 0, 0, 0, 1, 1, 1, { metalness: 1, roughness: 0.16 })
}
export const presets = { Clementine: citrus, Mochi: bear, Morel: mushroom, Orbit: chrome }
export function make(name) {
  const g = new T.Group()
  presets[name](g)
  return g
}
// Imported files may contain arbitrary URI references. Only embedded data is supported.
const draco = new DRACOLoader().setDecoderPath('/runtime/').setWorkerLimit(2)
export async function parse(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  const bytes = await file.arrayBuffer()
  let model
  if (['glb', 'gltf', 'vrm'].includes(ext)) {
    const manager = new T.LoadingManager()
    manager.setURLModifier((url) => {
      if (!/^(blob:|data:)/.test(url)) throw Error('Embed textures and buffers in a single GLB')
      return url
    })
    const loader = new GLTFLoader(manager).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder)
    if (ext === 'vrm') return (await import('./vrm.js')).humanoid(loader, bytes)
    model = (await loader.parseAsync(bytes, '')).scene
  } else if (ext === 'obj') model = new OBJLoader().parse(new TextDecoder().decode(bytes))
  else if (['stl', 'ply'].includes(ext)) {
    const geo = (ext === 'ply' ? new PLYLoader() : new STLLoader()).parse(bytes)
    if (!geo.attributes.normal) geo.computeVertexNormals()
    model = new T.Mesh(
      geo,
      mat(geo.attributes.color ? 0xffffff : 0xabb5c9, { vertexColors: !!geo.attributes.color }),
    )
  } else throw Error('Choose VRM 1.0, GLB, embedded glTF, OBJ, PLY or STL')
  let count = 0
  model.traverse((o) => {
    if (o.isLight || o.isCamera) o.visible = false
    if (o.isMesh) {
      count++
      for (const m of [].concat(o.material)) m.side = T.DoubleSide
    }
  })
  const bounds = new T.Box3().setFromObject(model, true),
    size = bounds.getSize(new T.Vector3())
  const span = Math.max(size.x, size.y, size.z)
  if (!count || !Number.isFinite(span) || span < 1e-7) throw Error('File has no usable mesh')
  model.position.sub(bounds.getCenter(new T.Vector3()))
  const g = new T.Group()
  g.add(model)
  g.scale.setScalar(2 / span)
  return g
}
export function dispose(g) {
  g.traverse((o) => {
    o.geometry?.dispose()
    if (o.material)
      for (const m of [].concat(o.material)) {
        for (const value of Object.values(m))
          if (value?.isTexture) {
            value.image?.close?.()
            value.dispose()
          }
        m.dispose()
      }
  })
}
