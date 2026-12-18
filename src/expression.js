// All channels are continuous. Left and right refer to the performer, before mirroring.
const sat = (x) => Math.max(0, Math.min(1, x))
export function controls(values, neutral = {}) {
  const score = (name) =>
    sat(((values[name] || 0) - (neutral[name] || 0)) / Math.max(0.35, 1 - (neutral[name] || 0)))
  const mean = (key) => (score(key + 'Left') + score(key + 'Right')) / 2
  const pair = (side) => ({
    smile: sat(score('mouthSmile' + side) * 1.4),
    frown: sat(score('mouthFrown' + side) * 2.25),
    inner: score('browInnerUp') - score('browDown' + side) * 1.5,
    outer: score('browOuterUp' + side) - score('browDown' + side) * 0.75,
    open: sat(
      1 -
        1.55 * score('eyeBlink' + side) -
        0.38 * score('eyeSquint' + side) +
        0.2 * score('eyeWide' + side),
    ),
  })
  return {
    left: pair('Left'),
    right: pair('Right'),
    open: sat(score('jawOpen') * 1.85 - score('mouthClose') * 0.7),
    round: sat(score('mouthPucker') + score('mouthFunnel') * 0.9),
    stretch: sat(mean('mouthStretch') + mean('mouthSmile') * 0.62),
    shift: score('mouthLeft') - score('mouthRight') + 0.45 * (score('jawLeft') - score('jawRight')),
    press: mean('mouthPress'),
    upper: mean('mouthUpperUp'),
    lower: mean('mouthLowerDown'),
    gazeY: mean('eyeLookDown') - mean('eyeLookUp'),
    puff: score('cheekPuff'),
  }
}
export function expressionFilter() {
  const smooth = {}
  let neutral = {}
  let current = controls({})
  return {
    update(values, dt) {
      if (!values) return
      for (const [key, value] of Object.entries(values)) {
        if (!Number.isFinite(value)) continue
        const speed = key.startsWith('eyeBlink') ? 0.095 : key.startsWith('brow') ? 0.03 : 0.05
        smooth[key] =
          (smooth[key] ?? value) + (value - (smooth[key] ?? value)) * (1 - Math.exp(-dt * speed))
      }
      current = controls(smooth, neutral)
    },
    calibrate() {
      neutral = { ...smooth }
    },
    reset() {
      neutral = {}
    },
    get values() {
      return current
    },
    get raw() {
      return smooth
    },
  }
}
