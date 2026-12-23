[![FORMA — Image to 3D Studio for web and desktop](./docs/cover.svg)](https://forma-studio-3d.vercel.app/)

<p align="center">
  <strong><a href="https://forma-studio-3d.vercel.app/studio/#gpu">Launch GPU Studio</a></strong>
  &nbsp; · &nbsp; <strong><a href="https://github.com/70174636/FORMA/releases/download/v1.0.0/FORMA-Setup-1.0.0.exe">Download for Windows x64 (1.70 GB)</a></strong>
  &nbsp; · &nbsp; <a href="https://70174636.github.io/FORMA/FORMA-demo.webm">Watch the demo</a>
  &nbsp; · &nbsp; <a href="./docs/knot.glb?raw=true">Download the 3D model</a>
  &nbsp; · &nbsp; <a href="#verify-the-project">Verify the project</a>
</p>

**Try the live demo** — Open [GPU Studio](https://forma-studio-3d.vercel.app/studio/#gpu) and select **Import image**. No account or installation is required. Use a non-sensitive photo. Images travel through ngrok to the project's Kaggle GPU while the host session is running. If cloud processing fails, choose **OK** to continue with TripoSR in the same tab. Browser processing can download up to 1.86 GB on first use and take several minutes. You can also [watch the recorded demo](https://70174636.github.io/FORMA/FORMA-demo.webm).

# FORMA

Turn a single image into a textured mesh, inspect it from different angles and export it for use in another 3D editor. FORMA runs in a browser and as a Windows desktop application.

## Install FORMA on Windows

1. Download [FORMA-Setup-1.0.0.exe](https://github.com/70174636/FORMA/releases/download/v1.0.0/FORMA-Setup-1.0.0.exe) for Windows 10 or 11 on an x64 PC. The download includes the full TripoSR encoder, the decoder and U²-Net.
2. The installer is unsigned. Check its SHA-256 against [SHA256SUMS.txt](https://github.com/70174636/FORMA/releases/download/v1.0.0/SHA256SUMS.txt) before opening it. In PowerShell, run `Get-FileHash .\FORMA-Setup-1.0.0.exe` from the download folder.
3. Run the installer, choose the destination and launch **FORMA AI 3D Studio** from the Start menu. Leave **Run locally** and **Quality** selected, then import a photo. Reconstruction works offline after installation.

The [release page](https://github.com/70174636/FORMA/releases/tag/v1.0.0) lists the installer and checksum. The source ZIP is for development.

## One image, three views

| Input PNG | Textured mesh | Wireframe at an angle |
| :---: | :---: | :---: |
| [![Transparent image of a blue and violet knot](./demo-input.png)](./demo-input.png) | [![Front of the generated knot](./docs/surface.png)](./docs/surface.png) | [![Mesh viewed from the side in wireframe mode](./docs/wire.png)](./docs/wire.png) |

This archived example uses the earlier outline-based web editor. The transparent PNG supplies the outline. Rotate the result to see how the outline gains thickness and where the crossing strands join. A single view leaves some overlaps ambiguous.

**Reference export** &nbsp; 68,524 vertices · 137,072 triangles · 1 embedded texture · [GLB file](./docs/knot.glb?raw=true)

## Project details

| Field | Details |
| --- | --- |
| **Project Title** | FORMA — AI Image-to-3D Reconstruction and Modeling Studio |
| **Developer** | Fiza Nadeem |
| **SAP / Roll ID** | `70174636` |
| **Contact Email** | [70174636@student.uol.edu.pk](mailto:70174636@student.uol.edu.pk) |
| **GitHub Profile** | [github.com/70174636](https://github.com/70174636) |
| **Repository URL** | [github.com/70174636/FORMA](https://github.com/70174636/FORMA) |
| **Live Deployed Link** | [Launch GPU Studio](https://forma-studio-3d.vercel.app/studio/#gpu) |
| **Browser-only alternatives** | [Local browser processing](https://forma-studio-3d.vercel.app/studio/) · [GitHub Pages mirror](https://70174636.github.io/FORMA/) |
| **Demo Video** | [Watch the desktop AI workflow](https://70174636.github.io/FORMA/FORMA-demo.webm) · [Download the recording](./FORMA-demo.webm?raw=true) |
| **Supported Platforms** | Web browsers with WebGL 2 · Windows x64 desktop |
| **Core Tech Stack** | `JavaScript` · `Three.js` · `Electron` · `Node.js` · `ONNX Runtime` |
| **File Formats** | Import `JPG`, `PNG`, `WebP` · Save scenes as `.forma` · Export `GLB` and `PNG` |
| **Verification** | [Export check](./docs/check-export.cjs) · [Desktop test](./verify.cjs) |
| **Status** | Live web editor · Windows desktop build · [Test results](#verify-the-project) |

## Try the model in your browser

### Use the Windows engine with the live website

With Node.js, project dependencies and the Windows models installed in `%LOCALAPPDATA%\FORMA-Models` (including `tripo-int8.onnx` for Fast), run **Start-FORMA-Web.cmd**. Keep its window open and allow local network access if prompted. The [paired Studio](https://forma-studio-3d.vercel.app/studio/#desktop) sends image pixels to the loopback service on this PC. Closing the launcher stops access. Only use this mode while you trust the hosted Studio. The regular website runs independently.

Fast in paired mode uses the compact TripoSR encoder and a 178³ surface grid. Quality uses the full encoder. Timing depends on memory, CPU load and the image.

### Browser only

**Quality** is the web default and runs TripoSR. **Preview** targets a result within two minutes. It tries cached TripoSR files when available. If the model is missing or inference runs out of time, Studio builds an exportable textured preview from the subject outline. Its depth is estimated and the back is mirrored. Check the cutout and side view before presenting. Device speed and manual cutout edits can affect timing.

**Optional local files** — To use a pack you already have, click **Load AI pack**, select `FORMA-Desktop.forma-ai`, then import your photo. The Studio reads the selected file on your device. Browsers supporting file handles can remember the selection. If permission expires, choose **Reconnect AI pack**. An internet connection is still needed to load the site.

To build a desktop pack, place the full encoder, IS-Net and the optional INT8 encoder from the Windows model folder together. From a development checkout with Node.js, run the following in PowerShell.

```powershell
node docs/make-ai-pack.cjs "$env:LOCALAPPDATA\FORMA-Models\image_to_triplanes.onnx" "FORMA-Desktop.forma-ai" --desktop
```

The desktop pack is about 2.31 GB. The original 1.69 GB pack remains compatible and uses U²-Net. A pack is optional. The public Studio can download the full encoder and [IS-Net](https://huggingface.co/jellybox/isnet-general-use/tree/bc3706ce4ee38a3db2c3c58082a92582fcdfcfdc) directly into browser storage.

1. [Download the knot image](./demo-input.png?raw=true) and open [FORMA Studio](https://forma-studio-3d.vercel.app/studio/).
2. Choose **Import image** with **Quality**, **Photo texture** and **Auto generate** enabled. For a quicker AI mesh select **Fast** in **Import settings** before importing. Both **Fast** and **Quality** can exceed two minutes and download missing models (about 1.86 GB in Quality). Keep the tab open during generation.
3. Drag to orbit. Choose **Three-quarter** and **Wireframe** to inspect the surface. Use **Reset View** to return to the front.
4. Choose **Save** to keep an editable `.forma` scene, **Export GLB** for a portable model or **Save PNG** for a clean render.

[![Web editor with the knot selected, reconstruction settings at left and object properties at right](./docs/studio.png)](https://forma-studio-3d.vercel.app/studio/)

**Using your own photo?** Choose one object against a contrasting background. If nearby objects appear in the mesh, choose **Edit last cutout**, use **Erase** and **Restore**, then generate again. Additional browser runtime files load on demand. Image processing happens in the browser.

## How FORMA estimates shape

Quality mode uses the same TripoSR encoder, decoder and surface extraction grid on the web and Windows. With the desktop pack, both modes also use the same segmentation models as a fully configured Windows installation. Browser processing times and floating-point results can differ.

| Stage | Browser | Windows desktop |
| --- | --- | --- |
| Select the subject | Use existing transparency, IS-Net at 1024 px in Quality, or U²-Net at 320 px in Fast. Standard packs and standalone encoders use U²-Net. | Use transparency or an ONNX segmentation model. |
| Estimate depth | Quality runs ten groups of TripoSR layers in a WebAssembly worker. Fast samples a 112³ grid using the INT8 encoder when available. | Encode the image into three feature planes, sample a density grid and extract the surface with Surface Nets. |
| Apply appearance | Both modes project the photo onto visible surfaces and infer colors for hidden areas. | Project the photo onto visible faces and use inferred colors elsewhere. |
| Requirements | Desktop browser with WebGL 2, WebAssembly and memory for inference. Use current Chrome or Edge for model storage. | Windows x64 and compatible model files for local AI inference |

TripoSR infers hidden geometry. A single photo cannot determine exact dimensions or unseen details.

### Follow the data through the code

```mermaid
flowchart LR
    A[Photo] --> B[Editable cutout]
    B --> C[Browser TripoSR]
    B --> D[Desktop inference]
    C --> E[Three.js scene]
    D --> E
    F[Primitive shapes] --> E
    E --> G[FORMA project]
    E --> H[GLB model]
    E --> I[PNG render]
```

| Area | Implementation |
| --- | --- |
| Browser import and mesh generation | [browser.js](./browser.js) · [Quality worker](./engine/tripo.mjs) · [Subject segmentation](./engine/subject.mjs) |
| Selection and texture projection | [surface.js](./surface.js) |
| Desktop inference and process bridge | [local-engine.cjs](./local-engine.cjs) · [main.js](./main.js) · [preload.js](./preload.js) |
| Editing, rendering and export | [modeling.js](./modeling.js) · [studio.js](./studio.js) · [renderer.js](./renderer.js) |

## Build a scene without a photo

Choose **Model from scratch** or [download the editable scene](./modeling-demo.forma?raw=true) and choose **Open**. Add a cube, sphere, cylinder, cone, torus or plane. Select an object to edit its coordinates, base color, roughness and metallic finish.

| Task | Control |
| --- | --- |
| Orbit, pan, zoom | Left drag, right drag, scroll |
| Add a mesh or duplicate the selection | `Shift+A` or `Shift+D` |
| Move, rotate, scale | `G`, `R`, `S` and the on-screen handles |
| Frame a selection | `F` |
| Present the scene | Turn on **Turntable** and **Hide edit handles** |

## Verify the project

Run `node docs/check-web-assets.mjs` with Node.js 24 to test the compressed runtime, a simulated download interruption, reuse across stages and local pack loading.

### Check the TripoSR files

Run `node docs/check-tripo.cjs "path/to/image_to_triplanes.onnx"` from the repository root. This checks the SHA-256 digest of each of the ten encoder groups and the bundled decoder. For a visual test, import a single object in **Quality**, wait for all ten stages to finish, then inspect the result in **Three-quarter** and export a GLB.

### Check the reference model

From the repository root, run this with Node.js. No package installation is needed for this check.

```sh
node docs/check-export.cjs
```

```text
PASS | 68524 vertices | 137072 triangles | 1 embedded image
```

The [check](./docs/check-export.cjs) reads the committed GLB, checks the container length, finite coordinates, extent along all three axes, index bounds and embedded image range. It checks file structure, not reconstruction accuracy.

### Run the Windows app and tests

Install Node.js with npm. In PowerShell, run the following from a fresh checkout.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd start
```

The [desktop test](./verify.cjs) saves a cube and sphere, adds a cone, reopens the saved scene, checks the object count, sphere color and position, then decodes the recording. These checks passed without running AI inference.

```text
PASS: create, edit, save and restore two objects
PASS: demo video decodes
```

<details>
<summary><strong>Desktop AI demo, model files and installer</strong></summary>

[Watch the captioned recording](https://70174636.github.io/FORMA/FORMA-demo.webm) · [View the desktop result](./result.png)

The recording uses the same knot in **Fast** mode. It skips most of the 55.5-second inference wait on the demo PC. The recording also shows wireframe inspection and editing a second object.

The Windows release includes the three required models. Developers running from source can place compatible ONNX exports in `%LOCALAPPDATA%\FORMA-Models`. Existing compatible files there take precedence over the bundled models. Without the optional Fast encoder the app uses full precision.

| File | Purpose |
| --- | --- |
| `image_to_triplanes.onnx` | Full precision TripoSR encoder |
| `mlp.onnx` | Density and color decoder |
| `u2netp.onnx` | Foreground segmentation |
| `tripo-int8.onnx` | Optional Fast encoder |
| `isnet-general-use.onnx` | Optional Quality segmentation |

Choose **Import settings**, select **Fast**, disable **Auto generate**, import [demo-input.png](./demo-input.png) and click **Generate 3D** after reviewing the cutout.

To build an offline installer from source, place the original encoder at `engine/image_to_triplanes.onnx`, run `node docs/check-tripo.cjs engine/image_to_triplanes.onnx`, then run `npm.cmd run build` on Windows. The [release workflow](./.github/workflows/windows.yml) downloads and verifies the encoder before packaging.

</details>

### Run TripoSR in a local browser on Windows

With Node.js, the project dependencies and the ONNX files above installed, double-click `Start-FORMA-AI.cmd`. Keep the terminal open. The local Studio runs at [127.0.0.1:41738](http://127.0.0.1:41738/). Choose **Quality** before importing a single object. The first reconstruction can take several minutes on CPU.

The regular public Studio runs TripoSR in the browser. The Windows launcher also allows the paired Vercel tab to use the local engine. Stop it with Ctrl+C in its terminal. The optional cloud route uploads photos only when selected. See [engine choices, measurements and deployment](docs/compute.md).

## Credits

The repository includes [Three.js and example modules](./vendor/three-examples/LICENSE), [ONNX Runtime Web](./engine/ONNX-LICENSE.txt) and the [U²-Net segmentation model](./engine/U2NET-LICENSE.txt). FORMA uses [TripoSR](https://github.com/VAST-AI-Research/TripoSR) with the [ONNX exports](https://huggingface.co/yapaymizeka/image-to-3d) for web and desktop reconstruction. The [TripoSR license](./engine/TripoSR-LICENSE.txt) covers the bundled decoder. The browser uses [Surface Nets](./engine/isosurface-LICENSE.txt) for mesh extraction.
