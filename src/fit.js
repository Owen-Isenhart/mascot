// Find the broadest continuous patch of the front silhouette with a two-pass
// chamfer distance transform. A slight center bias breaks ties on flat shapes.
export function fitSilhouette(pixels, width, height) {
  const d = new Float32Array(width * height)
  const cx = width / 2,
    cy = height * 0.475,
    r = height * 0.292
  for (let i = 0; i < d.length; i++) d[i] = pixels[4 * i + 3] > 127 ? Infinity : 0
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      d[i] = Math.min(
        d[i],
        1 + d[i - 1],
        1 + d[i - width],
        1.414 + d[i - width - 1],
        1.414 + d[i - width + 1],
      )
    }
  let best = 0,
    center
  for (let y = height - 2; y > 0; y--)
    for (let x = width - 2; x > 0; x--) {
      const i = y * width + x
      d[i] = Math.min(
        d[i],
        1 + d[i + 1],
        1 + d[i + width],
        1.414 + d[i + width - 1],
        1.414 + d[i + width + 1],
      )
      const score = d[i] - 0.13 * Math.hypot(x - cx, y - cy)
      if (score > best) {
        best = score
        center = [(x + 0.5 - cx) / r, (cy - y - 0.5) / r, d[i] / r]
      }
    }
  if (!center) return {}
  const [x, y, radius] = center
  const k = Math.min(1, Math.max(0.12, radius * 1.13))
  return {
    leftPin: [x - 0.3 * k, y - 0.06 * k],
    rightPin: [x + 0.3 * k, y - 0.06 * k],
    mouthPin: [x, y + 0.29 * k],
    eyeSize: 0.255 * k,
    mouthSize: 0.36 * k,
    scale: Math.min(1.65, 1 / k),
    x: -x,
    y: -y,
  }
}
