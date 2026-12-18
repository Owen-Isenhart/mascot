import { mkdirSync, copyFileSync, readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const dir = 'public/runtime/'
mkdirSync(dir, { recursive: true })
for (const file of ['vision_wasm_internal', 'vision_wasm_nosimd_internal']) {
  for (const ext of ['js', 'wasm'])
    copyFileSync(
      'node_modules/@mediapipe/tasks-vision/wasm/' + file + '.' + ext,
      dir + file + '.' + ext,
    )
}
for (const [path, hash] of [
  [
    'pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
    '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
  ],
  [
    'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  ],
  [
    'face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
  ],
  [
    'image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite',
    'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0',
  ],
]) {
  const file = dir + path.split('/').pop()
  const valid = () =>
    existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === hash
  if (!valid())
    execFileSync(
      'curl',
      [
        '--retry',
        '3',
        '-fsSL',
        'https://storage.googleapis.com/mediapipe-models/' + path,
        '-o',
        file,
      ],
      { stdio: 'inherit' },
    )
  if (!valid()) throw Error('Model checksum failed for ' + file)
}

for (const file of ['draco_decoder.wasm', 'draco_wasm_wrapper.js', 'draco_decoder.js']) {
  copyFileSync('node_modules/three/examples/jsm/libs/draco/gltf/' + file, dir + file)
}
