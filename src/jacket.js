import * as T from 'three'

// A ribbed, high collar gives the head a continuous attachment even at full rotation.
// Cross sections are specified from the chin down, in head-radius units.
export function jacket() {
  const group = new T.Group()
  const knit = new T.MeshStandardMaterial({ color: 0x424958, roughness: 0.92, side: T.DoubleSide })
  const trim = new T.MeshStandardMaterial({ color: 0x2d3038, roughness: 0.88, side: T.DoubleSide })
  const seam = new T.MeshStandardMaterial({ color: 0x737985, roughness: 0.93 })
  function loft(rows, material, rib = 0) {
    const points = [],
      indices = [],
      n = 160
    for (let j = 0; j < rows.length; j++) {
      const [y, w, d, sag = 0] = rows[j]
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * 2 * Math.PI,
          fold = 1 + rib * Math.sin(a * 64) + 0.009 * Math.sin(a * 8 + j * 0.4)
        points.push(w * Math.sin(a) * fold, -y - sag * Math.cos(a) ** 2, d * Math.cos(a) * fold)
        if (i && j) {
          const k = j * (n + 1) + i
          indices.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1)
        }
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    group.add(new T.Mesh(geo, material))
  }
  loft(
    [
      [0.58, 0.39, 0.34],
      [0.64, 0.455, 0.44],
      [0.73, 0.49, 0.46],
      [1.1, 0.55, 0.53, 0.055],
      [1.21, 0.58, 0.56, 0.05],
    ],
    trim,
    0.015,
  )
  loft(
    [
      [0.94, 0.48, 0.42],
      [1.02, 0.6, 0.57, 0.09],
      [1.06, 0.72, 0.64, 0.11],
      [1.17, 1.1, 0.74, 0.21],
      [1.28, 1.48, 0.81, 0.22],
      [1.4, 1.67, 0.87, 0.22],
      [1.64, 1.83, 0.92, 0.21],
      [2, 1.91, 0.97, 0.16],
      [3.8, 2.18, 1.02],
      [7, 2.28, 1.1],
    ],
    knit,
  )
  loft(
    [
      [0.96, 0.48, 0.47],
      [0.99, 0.6, 0.56, 0.08],
      [1.06, 0.68, 0.625, 0.11],
      [1.12, 0.67, 0.636, 0.12],
    ],
    trim,
    0.009,
  )
  function line(coords, material, radius) {
    const curve = new T.CatmullRomCurve3(coords.map(([x, y, z]) => new T.Vector3(x, -y, z)))
    group.add(new T.Mesh(new T.TubeGeometry(curve, 28, radius, 7), material))
  }
  for (const side of [-1, 1]) {
    line(
      [
        [0.51 * side, 1.15, 0.42],
        [0.83 * side, 1.42, 0.635],
        [1.16 * side, 1.89, 0.77],
        [1.3 * side, 2.8, 0.8],
      ],
      trim,
      0.012,
    )
  }
  line(
    [
      [0, 1.21, 0.65],
      [0, 1.61, 0.89],
      [0, 2.19, 0.99],
      [0, 3.8, 1.045],
    ],
    trim,
    0.03,
  )
  line(
    [
      [0, 1.21, 0.68],
      [0, 1.61, 0.92],
      [0, 2.19, 1.02],
      [0, 3.8, 1.07],
    ],
    seam,
    0.009,
  )
  const zip = new T.Mesh(
    new T.BoxGeometry(0.07, 0.16, 0.04),
    new T.MeshStandardMaterial({ color: 0xa9acb3, metalness: 0.75, roughness: 0.28 }),
  )
  zip.position.set(0, -1.31, 0.765)
  zip.rotation.x = -0.45
  group.add(zip)
  return { group, knit }
}
