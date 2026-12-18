// Crop around the ears when a distant performer would otherwise occupy
// only a few pixels in the face detector. Preserve the camera aspect ratio.
export function faceRegion(p) {
  if (!p || ![0, 7, 8, 11, 12].every((i) => p[i]?.visibility > 0.5)) return null
  const x = (p[7].x + p[8].x + p[0].x) / 3
  const y = (p[7].y + p[8].y + p[0].y) / 3
  if (y >= (p[11].y + p[12].y) * 0.5) return null
  const distance = (a, b) => Math.hypot(((p[a].x - p[b].x) * 16) / 9, p[a].y - p[b].y)
  const size = Math.max(0.23, distance(7, 8) * 3.5, distance(11, 12) * 1.18)
  if (!Number.isFinite(x + y + size) || size > 0.86) return null
  return {
    size,
    x: Math.max(0, Math.min(1 - size, x - size / 2)),
    y: Math.max(0, Math.min(1 - size, y - size / 2)),
  }
}
