import { measureFace, measureHeads } from './motion'
import {
  FaceLandmarker,
  ImageSegmenter,
  PoseLandmarker,
  HandLandmarker,
  FilesetResolver,
} from '@mediapipe/tasks-vision'
const configs = {
  face: [
    FaceLandmarker,
    'face_landmarker.task',
    { numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true },
  ],
  mask: [
    ImageSegmenter,
    'selfie_multiclass_256x256.tflite',
    { outputConfidenceMasks: true, outputCategoryMask: false },
  ],
  pose: [
    PoseLandmarker,
    'pose_landmarker_full.task',
    { numPoses: 1, outputSegmentationMasks: false },
  ],
  hands: [HandLandmarker, 'hand_landmarker.task', { numHands: 2 }],
}
let task, kind
self.onmessage = async ({ data: { init, frame, time, gpu } }) => {
  try {
    if (init) {
      kind = init
      const files = await FilesetResolver.forVisionTasks('/runtime')
      const [Task, model, options] = configs[kind]
      const create = (delegate) =>
        Task.createFromOptions(files, {
          baseOptions: { delegate, modelAssetPath: '/runtime/' + model },
          runningMode: 'VIDEO',
          ...options,
        })
      task =
        gpu && kind !== 'face'
          ? await create('GPU').catch(() => create('CPU'))
          : await create('CPU')
      self.postMessage({ ready: true })
    } else if (kind === 'mask') {
      task.segmentForVideo(frame, time, ({ confidenceMasks: m }) => {
        const body = measureHeads(
          m[0].width,
          m[0].height,
          m[1].getAsFloat32Array(),
          m[3].getAsFloat32Array(),
          m[4].getAsFloat32Array(),
        )
        self.postMessage({ body, time })
      })
    } else {
      const r = task.detectForVideo(frame, time)
      if (kind === 'face') {
        const face = measureFace(r.faceLandmarks[0], r.facialTransformationMatrixes[0]?.data)
        if (face)
          face.shapes = Object.fromEntries(
            r.faceBlendshapes[0].categories.map((c) => [c.categoryName, c.score]),
          )
        self.postMessage({ face, time })
      } else if (kind === 'pose') {
        self.postMessage({ time, screen: r.landmarks[0], world: r.worldLandmarks[0] })
      } else {
        self.postMessage({
          time,
          hands: r.landmarks.map((points, i) => ({
            points,
            world: r.worldLandmarks[i],
            label: r.handedness[i][0].categoryName,
          })),
        })
      }
    }
  } catch (error) {
    self.postMessage({ error: String(error) })
  } finally {
    frame?.close()
  }
}
