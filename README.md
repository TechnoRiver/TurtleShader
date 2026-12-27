# TurtleShader · Pelagic

[![Sea turtle swimming through open water, with fine growth lines on the shell and a school of fish in the background](images/pelagic-portrait.png)](videos/pelagic-swim.mp4)

> **This is not a video. Every pixel is generated in real time using pure mathematical functions in GLSL. There isn't a single imported 3D polygon mesh, image texture, or precomputed geometry asset anywhere in the scene. The turtle itself is sculpted entirely from mathematical Signed Distance Functions (SDFs).**
 
[Watch the Pelagic swim](videos/pelagic-swim.mp4) · [Watch the original and Pelagic side by side](videos/pelagic-comparison.mp4)

An offline, procedural sea turtle study based on [TechnoRiver/TurtleShader](https://github.com/TechnoRiver/TurtleShader). The turtle, water, fish, seabed, light and movement are all evaluated from equations in GLSL. No images, textures, models, geometry files, ML weights or online services are used.

Back in **2019**, writing a detailed, organic 3D shader like this was a labor of love. Hand-crafting realistic anatomy, layered underwater lighting, caustics and surface detail purely from equations could take weeks of trial and error — the kind of passion project a graphics programmer could only dream of pulling together in their spare time. Today  **Grok Bot** created the original TurtleShader from a few prompts, a reference image and a reference video. **Astra 6.3** helped refine the turtle’s anatomy, shell, swimming motion and underwater lighting for the Pelagic update.

## Advanced Rendering Features

### Original shader

The original shader combines **volumetric light shafts** with exponential Beer–Lambert absorption, drifting marine snow and rising air bubbles. At Balanced quality, it takes 18 jittered samples along each viewing ray. Henyey–Greenstein phase scattering controls how bright the shafts appear from different angles, and interleaved gradient noise softens visible bands. **Volumetric subsurface scattering** lets sunlight filter through thin flipper edges and skin folds.

Surface shading combines dual-lobe GGX highlights, Schlick Fresnel, wet clearcoat and reflections of Snell’s window. Raymarched soft shadows and ambient occlusion give depth to the neck folds and shell seams. Micro-cavity and specular occlusion keep those creases from catching too much light. Animated **RGB caustics** cross the turtle and the seabed, where fractal Brownian motion (FBM) shapes the coral sand and ridged rocks. ACES filmic tone mapping and a subtle vignette finish the frame.

### What Pelagic adds

- **Shell and skin.** Each shell plate, or scute, has its own growth centre. Fine fibres radiate from it, crossing growth rings, scratches and mineral flecks. The flipper scales now catch light as the blades bend because the shader recalculates their surface relief in the moving flipper’s own coordinates.
- **Face and movement.** A rounded beak, curved jaw, recessed eyes and fine iris detail give the face more definition. The eyelids close during a blink, and neck folds compress as the head leads the body into a turn.
- **Open ocean and reef.** The Portrait camera frames the turtle against deep blue water, moving shafts of sunlight and a small school of fish. The Reef preset brings back the rolling seabed, caustics and bubbles.
- **Underwater lighting.** Water-relative Fresnel reflectance and GGX shading with Smith masking soften the sheen on the shell. Short light probes estimate how much sunlight passes through the thinner parts of the flippers.
- **Native rendering.** Offline capture combines up to 64 samples per pixel. A thin-lens camera controls depth of field, and sampling across the sun’s disc softens shadows. The shader generates each frame directly at the selected output size.

## Videos and screenshots

[![Four-second animated preview of the Pelagic swim](images/pelagic-swim.gif)](videos/pelagic-swim.mp4)

[**Pelagic swim · 8 seconds · 24 fps**](videos/pelagic-swim.mp4) — Watch the scales catch the light during the downstroke and the turtle blink near 2.8 seconds.

[![Original shader on the left and Pelagic on the right, rendered from the same portrait camera at 1.15 seconds](images/pelagic-comparison.png)](videos/pelagic-comparison.mp4)

[**Side-by-side comparison · 8 seconds · 24 fps**](videos/pelagic-comparison.mp4) — The first four seconds show each version’s default camera. At four seconds the cameras match, making it easier to compare the eye, shell seams and flipper scales.

### Scene

![Pelagic in the Scene tab with eight camera presets, open ocean lighting and playback controls](images/pelagic-scene.png)

| Sculpt | Export |
| --- | --- |
| ![Sculpt tab with controls for the shell, flippers, head and scutes](images/pelagic-sculpt.png) | ![Export tab with MP4, frame size, samples, focus and sunlight settings](images/pelagic-export.png) |
| Adjust the turtle’s proportions and surface relief while it swims. | Set the output size, frame rate, depth of field and sample count. |

## Run

Unzip the folder and open **index.html** in a WebGL 2 desktop browser with hardware acceleration. Keep the files together. No server, package manager or build step is required. The first frame and first comparison may take a while to compile.

- Drag to orbit. Scroll to zoom. Double-click the scene to restore the current preset.
- Press **Space** to play or pause and **H** to hide or show the controls. Escape leaves the clean view.
- The circular arrow returns to the opening frame at 1.15 seconds. Drag the timeline to inspect the stroke, the blink near 2.8 seconds and the turn.
- **Compare** shows the original on the left and Pelagic on the right. Select **Match cameras** for the same view on both sides. Both clocks share the same time and swim speed. Sculpting affects Pelagic alone.
- **Scene** includes eight views. Portrait restores the open ocean and fish. Reef selects a rolling seafloor and hides the fish. Environment and fish can also be changed independently. The school occupies a particular patch of water and can leave the view during orbiting.
- **Sculpt** has 13 controls. Double-click an individual slider to restore its initial value. Combining extreme sizes can reveal intersections between independently scaled body parts.
- If movement feels slow, choose Fast and 480 × 270 or 640 × 360. Comparison divides the available width between the views. Playback resolution and quality are separate from export.

## Export

The Export tab renders the **Pelagic** camera from the current time. It omits the interface and comparison panel. For a still, choose PNG. For silent video, choose MP4 (H.264) or WebM (VP9). Video needs WebCodecs and the corresponding encoder in your browser. If the codec is unavailable, try the other format or a smaller frame. The app does not transmit frames. Longer recordings use more memory because the final file is assembled locally.

1. Start with 720p and 4 samples per pixel. For fine shell fibres and soft edges, try 8 or 16. 32 and 64 samples are intended for slow offline work.
2. Focus distance follows the estimated position of the near eye when changing view. Adjust manually for other subjects. Lens radius zero gives a pinhole camera. The solar radius controls the angular spread of direct light.
3. One sample uses the lens and light centres, as in interactive playback. Multiple samples integrate the aperture and solar disk. Larger radii require more samples for a smooth image.
4. Video frames are evaluated at exact timestamps, independent of render speed. Rendering uses horizontal strips with full-frame coordinates. Cancel takes effect between batches of GPU work. Save again repeats the last completed download.

## Implementation

| Phase | In this build |
| --- | --- |
| 1 | Open water, portrait camera, darker blue depth gradient, directed light shafts and a separate reef scene |
| 2 | Rounded superellipsoid beak, curved jaw, cheek and brow forms, nostril cuts, eye sockets, corneal highlights and radial irises |
| 3 | A weighted power diagram across the dome, five central and eight lateral sites, 22 marginal segments, plate-local growth fibres, mineral flecks, scratches and roughness |
| 4 | Regional skin coordinates, small scales under the jaw, a leading-edge scale row and surface-height gradients resampled on the deformed flippers |
| 5 | Water-relative Fresnel, GGX with Smith masking, cavity shading, short transmission probes, absorption and approximate volumetric scattering |
| 6 | A world-space school with analytic silhouettes and oscillating tails, drifting particles, reef bubbles and procedural caustics |
| 7 | Turn-dependent neck compression, eyelid motion, banking, head lead, feathering and delayed flipper flex |
| 8 | Native 1–64 sample integration, subpixel sampling, thin-lens depth of field, a finite sun, quality tiers and tiled offline capture |

The fragment source is readable in **pelagic.js**. **original.js** contains the original GLSL fragment string from the repository, including its original lighting and terrain. **studio.js** supplies a full-screen triangle computed from vertex IDs, camera controls and a WebGL 2 compatibility preamble. Both shaders run without texture samplers. Fine relief is evaluated at surface hits instead of during each raymarch step. Fish use analytic plane intersections and local silhouettes. The water and transmission terms approximate light transport. This is a procedural interpretation of the reference.

## Comparison settings

The [comparison movie](videos/pelagic-comparison.mp4) contains two continuous four-second segments at 24 fps, with 512 × 288 native pixels per view. At four seconds the original camera switches from its repository default to the Pelagic portrait camera. Pelagic uses four samples per pixel. The original shader takes one sample. The [comparison still](images/pelagic-comparison.png) uses the matched portrait camera at 1.15 seconds and 1280 × 720 per view, with eight Pelagic samples. Both use high raymarch quality, swim speed 1.10, and the original fragment shader on the left. The labels are added outside the render. The reference photograph was never passed into either shader.

## Credits

The source project is MIT licensed by TechnoRiver. See [LICENSE](LICENSE). The bundled mp4-muxer and webm-muxer scripts by Vanilagy are used only to package encoded video. Their licenses are included alongside the scripts.
