# Ocean Sea Turtle — Pure-Math 3D SDF Shader

## Neural render




![Ocean Sea Turtle swimming over sunlit seabed caustics](images/hero-swimming.png)

> **This is not a video, and there isn't a single 3D polygon mesh or image texture anywhere in this scene — it is a real-time 3D shader.**

Back in 2016, writing a detailed, organic 3D shader like this was an exhausting labor of love. Hand-crafting realistic anatomy, layered underwater lighting, caustics, and procedural surface detail purely from equations required weeks of tedious trial and error — the kind of passion project a graphics programmer could only dream of pulling together in their spare time. Today, **Grok Bot** can create a professional, real-time 3D shader from just a few prompts alongside a reference image and a reference video.

Every single pixel in this project is computed from **pure mathematical functions** in GLSL (`1,742` lines of fragment shader code, zero `sampler2D` or `texture2D` lookups, zero imported meshes, and zero external texture files). Everything — from the animated 3D geometry and asymmetric swimming kinematics to the carapace scutes, cranial and flipper scale patterns, albedo, micro-bump normal perturbation, roughness, clearcoat, and cavity occlusion maps — is evaluated analytically on the fly using Signed Distance Functions (SDFs), rotated-octave Fractional Brownian Motion (FBM), ridged FBM, and Worley/Voronoi fields.

## Advanced Rendering Features

Beyond procedural geometry and surface maps, the shader implements a full cinematic underwater rendering pipeline in real time. **Volumetric rendering** drives 18-step jittered 3D diagonal god rays using Henyey-Greenstein phase scattering and Interleaved Gradient Noise, layered with exponential Beer-Lambert depth absorption, multi-layer procedural marine snow bokeh, and sparse rising 3D oblate air bubbles. **Volumetric subsurface scattering (SSS)** transmits warm underwater sunlight softly through thinner flipper edges and skin folds. Surface shading combines dual-lobe GGX physically-based specular highlights with Schlick Fresnel, wet clearcoat and Snell's window reflections, raymarched soft shadows, macro ambient occlusion, micro-cavity AO tucked inside Voronoi scute seams and neck pleats, and specular occlusion. Overhead, animated **RGB chromatic underwater caustics** project across both the swimming turtle and a multi-octave FBM coral-sand and ridged-rock seabed, all finished through **ACES Filmic tonemapping** and subtle cinema vignetting.

## Screenshots

<table>
<tr>
<td width="600">

https://github.com/user-attachments/assets/bff2c3ab-75f2-49a7-8971-7160cda177ea

</td>
</tr>
</table>

Ten seconds of the hero swim, recorded in the app's neural rendering mode. Each frame is raymarched, then upscaled to 1280×720 with ONNX Real-ESRGAN at 24 fps. Use the player controls to play, pause, and scrub.

The same clip is stored in the repo as [`videos/neural-render-10s.mp4`](videos/neural-render-10s.mp4).

| Voronoi scales and wet clearcoat | God rays across the plastron |
| :---: | :---: |
| ![Close view of the turtle's head, glossy eye, and iridescent Voronoi shell over sunlit sand](images/head-voronoi-closeup.png) | ![Low angle of the turtle gliding through volumetric god rays, plastron lit from above](images/plastron-godrays.png) |

## Parametric SDF Sculpting (Live Controls)

Because the turtle's entire anatomy and shell pattern are defined by **pure mathematical Signed Distance Functions (SDFs)** and procedural Voronoi equations rather than static baked meshes, its proportions and surface relief can be sculpted continuously in real time without re-authoring any 3D assets. Open the **Turtle SDF** tab in the HUD to adjust 13 live parameters (all carried through to live playback, neural preview, and offline video recording):

![Turtle SDF control tab showing 13 live parametric sculpting sliders](images/sdf-controls-hud.png)

| Category | Parameters | Range |
| :--- | :--- | :--- |
| **Shell Shape** | Shell Dome, Shell Area, Shell Length | `0.55–1.45`, `0.68–1.28`, `0.78–1.25` |
| **Flippers** | Front Flipper Size, Front Flipper Curve, Rear Flipper Size | `0.65–1.40`, `0.40–1.70`, `0.60–1.45` |
| **Head, Snout & Eyes** | Snout Shape, Eye Spacing / Width, Eye Forward / Height, Head Size | `-0.45–0.55`, `0.75–1.30`, `-0.35–0.35`, `0.75–1.30` |
| **Shell Voronoi Pattern** | Voronoi Scale, Voronoi Jitter, Voronoi Depth | `0.55–1.80`, `0.15–1.35`, `0.30–1.80` |

## Running Locally (Zero Server Required)

The standalone webapp runs directly from disk (`file://`) with no build step or local server required:

1. Open `index.html` in a modern desktop browser (Chrome, Edge, Safari, or Firefox with WebGL enabled).
2. Drag to orbit, scroll to zoom, double-click to reset the camera, press `Space` to pause/resume, and press `H` to toggle the HUD.
3. Switch between the **Scene** tab (camera presets, live resolution, raymarch quality, swim speed, and offline video recording) and the **Turtle SDF** tab (live geometry and Voronoi sculpting plus **Reset Shape**).

## License

This project is licensed under the [MIT License](LICENSE). Bundled third-party files keep their own licenses, including Three.js and ONNX Runtime Web, which are also MIT.
