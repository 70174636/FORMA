# FORMA · AI 3D Studio

## Project details

| Field | Details |
| --- | --- |
| **Project Title** | FORMA — AI Image-to-3D Reconstruction and Modeling Studio |
| **Developer** | Fiza Nadeem |
| **SAP / Roll ID** | `70174636` |
| **Contact Email** | [70174636@student.uol.edu.pk](mailto:70174636@student.uol.edu.pk) |
| **GitHub Profile** | [github.com/70174636](https://github.com/70174636) |
| **Repository URL** | [github.com/70174636/FORMA](https://github.com/70174636/FORMA) |
| **Live Deployed Link** | [https://forma-studio.trustworthyguppy64.chatgpt.site](https://forma-studio.trustworthyguppy64.chatgpt.site) |
| **Web Studio** | [Open the 3D editor](https://forma-studio.trustworthyguppy64.chatgpt.site/studio/) · [GitHub Pages mirror](https://70174636.github.io/FORMA/) |
| **Demo Video** | [Watch the desktop AI workflow](https://70174636.github.io/FORMA/FORMA-demo.webm) · [Download the recording](./FORMA-demo.webm?raw=true) |
| **Supported Platforms** | Web browsers with WebGL 2 · Windows x64 desktop |
| **Core Tech Stack** | `JavaScript` · `Three.js` · `Electron` · `Node.js` · `ONNX Runtime` |
| **File Formats** | Import `JPG`, `PNG`, `WebP` · Save scenes as `.forma` · Export `GLB` and `PNG` |
| **Verification** | [Run the project checks](#verify-without-ai-weights) · [View test code](./verify.cjs) |
| **Status** | Web studio live on GitHub Pages · Desktop scene and video checks passed |

## Why FORMA?

FORMA lets you turn a photo into an editable surface, inspect its wireframe and combine it with other objects in a 3D scene. You can also start from a cube, sphere or other basic shape.

- **Web studio** — Import a JPG, PNG or WebP. U²-Net detects the subject in the browser. The editor estimates thickness from the outline, rounds the edges and mirrors the photo on the back. Use **Edit last cutout** to correct the selection. The first import downloads about 16 MB of runtime and model files. The photo stays on the device.
- **Windows desktop** — Use the local AI engine with separate model weights to estimate a 3D mesh from a single image. Compare the [input PNG](./demo-input.png) with the [generated mesh](./result.png).

![FORMA workspace](./home.png)

## Review the project

The silent, captioned recording shows the app importing a transparent PNG, generating a mesh locally, inspecting its wireframe and editing a second object. The input is a rendered knot. The recording skips most of the 55.5-second inference wait. The inferred geometry differs from the source, especially around overlapping loops.

### Run on Windows x64

Install Node.js with npm. Open a terminal in this folder and run

```powershell
npm.cmd ci
npm.cmd start
```

Choose **Model from scratch** or **Explore sample**. Neither requires a model download. To try a saved scene, choose **Open** and select `modeling-demo.forma`. Orbit with the left mouse button, pan with the right and zoom with the wheel.

### Verify without AI weights

```powershell
npm.cmd test
```

The Electron test creates two objects, changes the sphere's color and height, saves a temporary scene, adds a third object and reopens the saved scene. It checks the object count, color and height, then decodes the demo video and checks its resolution. Expect two PASS messages. This test does not run AI inference.

For a manual check, select a mesh and use G, R or S to switch transform tools. Try Shift+D to duplicate and F to frame the selection. Use **Export GLB** for a 3D file or **Save PNG** for a clean image.

## Optional local image reconstruction

The large ONNX weights are separate from the repository and the Windows installer. On the configured demo PC they reside in `%LOCALAPPDATA%\FORMA-Models`. The app expects compatible exports with these filenames.

| File | Purpose |
| --- | --- |
| image_to_triplanes.onnx | Full precision TripoSR encoder |
| mlp.onnx | Mesh decoder |
| u2netp.onnx | Foreground segmentation |
| tripo-int8.onnx | Optional Fast encoder |
| isnet-general-use.onnx | Optional Quality segmentation |

To reproduce the recorded workflow on a configured PC, select **Import settings**, choose **Fast**, turn off **Auto generate**, import `demo-input.png`, inspect the cutout and click **Generate 3D**. A single view cannot fully determine hidden surfaces. The optional remote backend requires separate credentials and is unnecessary for the modeling demo.

![Local reconstruction](./result.png)

## Source map

- `main.js` and `preload.js` handle Electron, files and the local inference process.
- `local-engine.cjs` performs segmentation and mesh extraction.
- `surface.js` handles the cutout and photo mapping.
- `renderer.js`, `modeling.js` and `studio.js` implement scene editing and rendering.
- `verify.cjs` contains the automated review test.

Run `npm.cmd run build` to create the Windows installer. The bundled Three.js examples are covered by the license in `vendor/three-examples/LICENSE`.
