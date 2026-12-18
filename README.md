# Mascot

A Linux VTuber studio for one performer. Choose **Floating** for a head alone or **Upper body** for a seated, chest-up avatar. Use any supported object as the head of the built-in suit, or import a VRM 1.0 humanoid. Tracking runs locally. Webcam pixels never enter the renderer.

![Mascot studio showing the Clementine starter model](docs/studio.png)

## Run

Use Node.js 22.12+ with npm, curl and a current Chromium or Chrome with WebGL 2 and hardware acceleration. In the checkout, run `./mascot` and open **http://127.0.0.1:5173**. The first launch installs locked packages and downloads four checksum-verified Google MediaPipe models. No root access or virtual camera is needed for the studio. Press Ctrl+C in the terminal to stop the server.

For a fresh checkout or manual setup, the equivalent steps are

```sh
git clone --branch work https://github.com/Owen-Isenhart/mascot.git
cd mascot
npm ci
npm run build
npm start
```

**Updating from the original build?** Close all old Mascot tabs and stop the running server first. Run `git pull --ff-only origin work`, then `./mascot` and open a fresh tab. Check that the mode selector shows **Upper body**.

## Set up a performance

1. Start the camera. Face it with your eyes open and your mouth relaxed. Select **Set neutral pose** to capture the resting expression and center your shoulders and zero your resting torso angle. Repeat after changing the camera position.
2. In **Upper body**, sit at your desk with both shoulders in frame. Keep the camera near eye level and leave space on either side for gestures. **Framing** adjusts the rendered crop. It does not change the area seen by the webcam.
3. Try raising one eyebrow, blinking, speaking, smiling, frowning and rounding your lips. Lip shapes are inferred visually. Mascot does not record the microphone or analyze speech. Turning off **Finger tracking** leaves the pose-based arm and wrist controls running.
4. Rest your hands below the frame, then raise one at a time. A visible hand can guide the arm when the elbow is hidden. When tracking disappears the arm briefly holds, then eases toward rest. A single webcam can confuse overlapping hands and cannot see fingers below the desk or measure exact depth. Hip and leg estimates are ignored.
5. Choose **Floating** to release the pose and hand workers. In either mode the preview and OBS use the same composited scene.

### VRM humanoids

Import a self-contained `.vrm` exported as VRM 1.0. The loader maps normalized humanoid bones, optional finger joints, spring bones, available facial presets and custom expressions named after MediaPipe blendshapes. Expression switches control animation on these models. They cannot remove geometry painted into a model. Floating mode crops a VRM near the neck, which may clip long hair or accessories. For a clean standalone head, import a separate head mesh.

Model proportions, bone orientation and authored expressions affect the result. VRM 0.x and arbitrary skeletal animation in GLB files are unsupported. Ordinary GLB files use the head importer.

## Use with OBS Studio

1. Start the camera in Mascot. Select **OBS → Copy source URL** to enable sharing.
2. In OBS on the same computer, choose **Sources → + → Browser**. Leave Local file unchecked. Paste the URL and set Width to **1280** and Height to **720**. The source provides the rendered scene without studio controls or audio.
3. To layer your avatar over gameplay, enable **Transparent background** in the Mascot OBS panel. The studio preview retains its background. Choose a separate microphone in OBS if needed.

Keep the studio open. The source URL stays the same in this browser profile, so after reloading the studio, start the camera and switch **OBS output** on again. The dot turns green when the source connects. Stopping the camera, entering placement mode or disabling OBS output clears the source. After closing the studio server, restart it before opening OBS or refresh the Browser Source once it is running. If Browser is missing, check [OBS Browser Source availability](https://obsproject.com/kb/browser-source) or use the optional virtual camera below.

## Webcam privacy

The webcam is processed on this computer. A detached video and offscreen capture surface feed the tracking workers. The workers return motion controls, coarse head bounds and body and hand landmarks. The scene shader has no webcam, face crop, room capture or segmentation image to display. Holes in the mesh reveal the selected background or rendered jacket. The preview, snapshots, OBS and virtual camera all use the same rendered scene.

This boundary covers Mascot's camera input. Choose imported photos, textures and models carefully. They are shown as supplied. **Remove physical webcam sources from OBS**, including sources below a transparent avatar or in nested scenes. Other apps and older versions can independently show the physical webcam. Anyone with access to the local source URL on this computer can view the rendered stream while sharing is enabled. The app saves fit settings and the OBS key in local storage. Reimport models and backgrounds after a reload.

## Tracking through a turn

When the face detector loses landmarks, Mascot hides projected features or relaxes the VRM expression and tracks the nearest head-shaped hair and face region. Upper body mode can also estimate yaw from the direction between the ears and nose. The model continues rotating based on the last measured direction, tilt and amount of visible face. Back-facing rotation is an estimate. If no usable position estimate remains, the avatar holds its pose until tracking resumes. A single webcam cannot measure the exact orientation of the back of a head. Hats, long hair, multiple people, low light and leaving the frame may affect positioning.

## Fit a head

1. Click a starter or drop a model into the window. **GLB** with embedded textures is preferred. Embedded glTF, OBJ geometry, STL and triangle PLY also work. Draco and Meshopt decoding are local. External buffers, sidecar materials, point clouds, KTX2 and animation playback are unsupported. For other formats export a self-contained GLB from Blender. Use a centered opaque mesh with a broad front for best coverage.
2. Drag the preview to inspect the mesh. **Adjust placement** sets the saved orientation. Use turn, tilt and roll, then **Fit points to this view** on a custom model. The algorithm finds a wide continuous region of the silhouette. It cannot infer the intended front of every object. Drag individual rings, set patch sizes and choose **Done**. Editing turns virtual output off. Right-click an imported thumbnail to remove it.
3. Choose the physical input in settings and click **Start camera**. In Upper body mode you can set the jacket color and collar shadow. Expand Head fit to adjust head scale and offsets. Mirror affects outgoing video too.
4. Use the studio, a solid color or an imported image for the background. For a room backdrop, load a face-free photo of the room.

Try the included [Jade cat model](examples/Jade.glb) with **Import model**. The file is in the examples directory of the checkout.

## Optional Linux virtual camera for calls

OBS Browser Source works without FFmpeg or a loopback device. For other apps, follow these steps.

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

The smoke test uses real inference on a file-backed Chromium camera. It imports OBJ and GLB, exercises placement, checks the OBS page over the real local relay in a second browser context, verifies transparency and disconnect, and tests FFmpeg conversion at the virtual camera socket boundary. Forced tracking loss uses a bright magenta frame to check both the absence of leaked camera pixels and continued avatar visibility. The test does not run OBS itself or write to a kernel device. Screenshots are in ignored `test-results/`.

For body tests, use a file-backed camera clip with visible arms and hands. The following command checks both additional workers and verifies that switching modes stops them. Omit `REQUIRE_HANDS` for a distant performer. Add `VRM=/path/to/avatar.vrm` to exercise a local VRM in both modes.

```sh
FIXTURE=/tmp/body.y4m REQUIRE_HANDS=1 node tests/body.mjs
```

### Physical camera checklist

- Sit still with hands below the camera for 15 seconds. Lean and turn each way, then wave with one hand, hide its elbow, reach across your chest and lower it. Check that the other arm stays relaxed and the moving arm returns to rest.
- Open settings after 15 seconds of tracking. Record displayed FPS and detector times in Upper body and Floating. These are render rate and worker turnaround, not glass-to-glass latency. For end-to-end latency film your face and the receiving preview together at 60 fps and count the frames between blinks.
- Blink, speak, turn away and look upward. Watch for the features to disappear while the model stays visible. Repeat with Jade and check the return to front-facing tracking. In OBS, test the source over a colored background and stop sharing to verify it clears.
- With output on, run `ffplay -f v4l2 /dev/video10` or select Mascot in a call. Confirm orientation, colors and continuity with another window focused. If something fails, capture the browser version, GPU, distribution, tracking stats and terminal error. No face footage is needed for initial diagnosis.

The development machine has no webcam, GPU acceleration or loopback device. In its two-CPU Chromium software renderer the portrait fixture gave roughly 3–4 fps in Upper body mode. Hardware latency and sustained 30 fps have not been verified. Check `chrome://gpu` if the settings panel reports software rendering.

## Implementation notes

- The [Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) runs in a dedicated worker. A second worker uses the [multi-class segmenter](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter) with GPU preference and CPU fallback. Connected components provide coarse position and scale during turns. The renderer smooths pose using quaternion interpolation.
- [Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js) supplies 33 screen and world landmarks. The seated solver uses the shoulder midpoint, slope and estimated depth difference. Motion filters reject small changes and isolated jumps. A fixed-length arm solver uses a visible elbow as a guide and keeps sleeves clear of the torso. [Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) supplies 21 points per hand. Wrist proximity, previous positions and handedness match both hands to arms together. Workers skip frames while busy.
- The optional [three-vrm](https://github.com/pixiv/three-vrm) adapter maps the same solved movements onto [humanoid bones](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/humanoid.md) and [expressions](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/expressions.md).
- [Three.js](https://threejs.org/docs/pages/GLTFLoader.html) renders an illuminated surface and depth texture. The compositor reconstructs object coordinates for the animated eyes and mouth. SwiftShader or llvmpipe live rendering drops to 640 × 360 and upscales. The standard path uses 1280 × 720 and multisampling.
- OBS receives uncompressed RGBA over a loopback WebSocket. Only one outstanding frame is allowed per viewer. The studio skips readback when no output is active.
- Output uses asynchronous GPU readback, a single outstanding RGBA frame on the loopback socket and FFmpeg conversion to planar YUV420 for [V4L2](https://ffmpeg.org/ffmpeg-devices.html#v4l2). The physical input and output target 30 fps. The bridge drops frames under load instead of buffering a backlog.
