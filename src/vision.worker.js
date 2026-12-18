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
        const mask = new Uint8Array(width * height * 4)
        const planes = m.map((p) => p.getAsFloat32Array())
        for (let i = 0; i < width * height; i++) {
          mask[i * 4] = 255 * (1 - planes[0][i])
          mask[i * 4 + 1] = 255 * Math.min(1, planes[1][i] + planes[3][i])
          mask[i * 4 + 2] = 255 * planes[2][i]
          mask[i * 4 + 3] = 255
        }
        self.postMessage({ mask, time, width, height }, [mask.buffer])
      })
    } else {
      const r = task.detectForVideo(frame, time)
      self.postMessage({
        points: r.faceLandmarks[0],
        matrix: r.facialTransformationMatrixes[0]?.data,
        time,
      })
    }
  } catch (e) {
    self.postMessage({ error: String(e) })
  } finally {
    frame?.close()
  }
}
