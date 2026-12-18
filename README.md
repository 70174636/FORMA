# FORMA · AI 3D Studio

**[Launch FORMA in your browser](https://70174636.github.io/FORMA/)** · [Desktop demo video](./FORMA-demo.webm)

The web edition supports modeling, the sample scene, project files, GLB and PNG exports. Its photo relief tool converts brightness into surface height locally. Full AI reconstruction requires the desktop engine and separate weights.

A Windows desktop application for creating, editing and exporting 3D scenes. Built with Electron, Three.js and ONNX Runtime.

**[Watch or download the demo video](./FORMA-demo.webm)** · [Input PNG](./demo-input.png) · [Generated mesh preview](./result.png)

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
