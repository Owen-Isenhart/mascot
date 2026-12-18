# Mascot

A local Linux webcam studio for replacing one head with a 3D model. Use a floating object or keep your shoulders and room in view. The eye and mouth switches control independently tracked patches from the camera. Both can be off.

![Mascot studio showing the Clementine starter model](docs/studio.png)

## Run

Use Node.js 22.12+ with npm, curl and a current Chromium or Chrome with WebGL 2 and hardware acceleration. In the checkout, run `./mascot` and open **http://127.0.0.1:5173**. The first launch installs locked packages and downloads two checksum-verified Google MediaPipe models. No root access or virtual camera is needed for the studio. Press Ctrl+C in the terminal to stop the server.

For a fresh checkout or manual setup, the equivalent steps are

```sh
git clone --branch work https://github.com/Owen-Isenhart/mascot.git
cd mascot
npm ci
npm run build
npm start
```

Camera frames, imported models and backgrounds stay on the computer. The output bridge listens on loopback and accepts frames from the exact studio origin above. Model settings are stored in this browser. Reimport your file after a reload to reuse them. The image and empty-room capture stay in memory. The snapshot button downloads the composited frame. Virtual output is visible to applications with access to the device.

## Fit a head

1. Click a starter or drop a model into the window. **GLB** with embedded textures is preferred. Embedded glTF, OBJ geometry, STL and triangle PLY also work. Draco and Meshopt decoding are local. External buffers, sidecar materials, point clouds, KTX2 and animation playback are unsupported. For other formats export a self-contained GLB from Blender. Use a centered opaque mesh with a broad front for best coverage.
2. Drag the preview to inspect the mesh. **Adjust placement** sets the saved orientation. Use turn, tilt and roll, then **Fit points to this view** on a custom model. The algorithm finds a wide continuous region of the silhouette. It cannot infer the intended front of every object. Drag individual rings, set patch sizes and choose **Done**. Editing turns virtual output off. Right-click an imported thumbnail to remove it.
3. Choose the physical input in settings, click **Start camera** and allow video. Check tracking before enabling output. In **Head**, adjust scale and offsets until the mesh covers hair and meets the neck. Tune **Neck blend** to taste. The mirror option affects the outgoing video too.
4. Choose the studio, a color, an image or the camera icon under Background. For **Floating** over the live room, select the camera icon and **Capture empty room**, then step out for five seconds. Keep the camera still. The room capture fills in hidden pixels while unoccluded areas update. Head mode can also use this capture to remove stray hair around a narrow object. Retake after lighting or camera changes.

This is a visual effect, not an anonymization tool. Tracking loss hides the model and falls back to the chosen backdrop. Parts of a real face or body can show through gaps, thin meshes, fast motion or inaccurate masks. The neck transition uses body-skin segmentation, contact shadows and color sampled from the mesh. It does not reconstruct a person's neck in 3D. Long hair, hands near the face, profiles and mismatched geometry can still reveal the seam.

## Send video to a Linux call

On Debian or Ubuntu, install packages for your running kernel. Check that device 10 is free before using this example.

```sh
sudo apt install ffmpeg v4l2loopback-dkms v4l-utils linux-headers-$(uname -r)
v4l2-ctl --list-devices
sudo modprobe v4l2loopback video_nr=10 card_label=Mascot exclusive_caps=1
cat /sys/class/video4linux/video10/name
```

The name should be **Mascot**. If the module is already loaded, modprobe won't reconfigure existing devices. Use an available loopback device with a Mascot label, or configure a separate one following the [upstream instructions](https://github.com/v4l2loopback/v4l2loopback#dynamic-device-management). For another number use e.g. `MASCOT_DEVICE=/dev/video12 ./mascot`. Check write permission on the device and DKMS or Secure Boot errors if setup fails. The server checks for a virtual device with a Mascot label and never loads kernel modules.

Click **Virtual camera** after starting the physical camera. Wait for the green dot, then open the call's device list and choose **Mascot**. With exclusive capabilities the device appears as an input only after the producer opens it. Reopen the call's device list if needed. Keep the studio open in a separate window. A browser may throttle background or minimized tabs. Use the microphone directly in your call.

## Verification

`npm test` checks the starter meshes, import normalization, rejected files and silhouette fitting. For the Chromium integration test, run the built studio in one terminal. In another, supply a local, well-lit, front-facing test clip and run

```sh
ffmpeg -i face.mp4 -t 3 -vf 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=15,format=yuv420p' /tmp/mascot.y4m
FIXTURE=/tmp/mascot.y4m CHROME=/usr/bin/chromium npm run smoke
```

This uses Chromium's file-backed camera and software WebGL, exercises both workers, imports an OBJ, drags a pin, toggles modes and features, captures a raw frame at the browser socket boundary and checks FFmpeg conversion. It also checks that the real server rejects an unrelated origin. Local screenshots in ignored `test-results/` can contain your face. The test does not write a kernel device.

### Physical camera checklist

- Open settings after 15 seconds of tracking. Record displayed FPS and face/mask times in Head and Floating. These are render rate and worker turnaround, not glass-to-glass latency. For end-to-end latency film your face and the receiving preview together at 60 fps and count the frames between blinks.
- Blink, speak, turn 45° each way, nod and move sideways. Check that patches move with the mesh and the lower edge meets the neck. Repeat with one custom GLB. Check the empty room and image backgrounds.
- With output on, run `ffplay -f v4l2 /dev/video10` or select Mascot in a call. Confirm orientation, colors and continuity with another window focused. If something fails, capture the browser version, GPU, distribution, tracking stats and terminal error. No face footage is needed for initial diagnosis.

The development machine has no webcam, GPU acceleration or loopback device. In its two-CPU Chromium software renderer the portrait fixture gave roughly 3–4 fps in Head mode. Hardware latency and sustained 30 fps have not been verified. Check `chrome://gpu` if the settings panel reports software rendering.

## Implementation notes

- The [Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) runs in a dedicated worker. Each result is paired with the corresponding camera frame. Pose smoothing adapts to motion. A second worker runs the [multi-class segmenter](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter) with a GPU preference and CPU fallback. Busy workers skip input to avoid a growing queue.
- [Three.js](https://threejs.org/docs/pages/GLTFLoader.html) renders a lit surface and depth texture. The compositor reconstructs object coordinates, maps the camera patches and feathers their boundaries against eyelid and outer lip landmarks. On detected SwiftShader or llvmpipe, live shading drops to 640 × 360 and is upscaled. The standard path uses 1280 × 720 and multisampling.
- Output uses asynchronous GPU readback, a single outstanding RGBA frame on the loopback socket and FFmpeg conversion to planar YUV420 for [V4L2](https://ffmpeg.org/ffmpeg-devices.html#v4l2). The physical input and output target 30 fps. The bridge drops frames under load instead of buffering a backlog.
