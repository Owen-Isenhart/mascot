import { measureFace, measureHeads } from './motion'
import { FaceLandmarker, ImageSegmenter, FilesetResolver } from '@mediapipe/tasks-vision'
let task, segment
self.onmessage = async ({ data: { init, frame, time, gpu } }) => {
  try {
    if (init) {
      segment = init === 'mask'
      const files = await FilesetResolver.forVisionTasks('/runtime')
      const model = segment ? 'selfie_multiclass_256x256.tflite' : 'face_landmarker.task'
      const create = (delegate) =>
        (segment ? ImageSegmenter : FaceLandmarker).createFromOptions(files, {
          baseOptions: { delegate, modelAssetPath: '/runtime/' + model },
          runningMode: 'VIDEO',
          ...(segment
            ? { outputConfidenceMasks: true, outputCategoryMask: false }
            : { numFaces: 1, outputFacialTransformationMatrixes: true }),
        })
      // GPU is especially valuable for the dense multi-class segmentation network.
      task = segment && gpu ? await create('GPU').catch(() => create('CPU')) : await create('CPU')
      self.postMessage({ ready: true })
    } else if (segment) {
      // Background, hair, body skin, face skin, clothing, accessories.
      task.segmentForVideo(frame, time, ({ confidenceMasks: m }) => {
        const { width, height } = m[0]
        const body = measureHeads(
          width,
          height,
          m[1].getAsFloat32Array(),
          m[3].getAsFloat32Array(),
          m[4].getAsFloat32Array(),
        )
        self.postMessage({ body, time })
      })
    } else {
      const r = task.detectForVideo(frame, time)
      self.postMessage({
        face: measureFace(r.faceLandmarks[0], r.facialTransformationMatrixes[0]?.data),
        time,
      })
    }
  } catch (e) {
    self.postMessage({ error: String(e) })
  } finally {
    frame?.close()
  }
}
