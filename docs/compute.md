# FORMA reconstruction routes

## Choosing an engine

- [Browser](https://forma-studio-3d.vercel.app/studio/) keeps pixels on the device. Quality uses IS-Net, the original TripoSR encoder and the 178³ mesh grid. First use can transfer 1.86 GB of weights. The browser may evict its stored files. An installed AI pack avoids that transfer. Preview is a separate, estimated-depth mode.
- [Windows](https://forma-studio-3d.vercel.app/studio/#desktop) requires Start-FORMA-Web.cmd on the same PC. The Vercel origin can submit pixels to the loopback service while the launcher is open. The server keeps only the latest cutout and mesh in memory for up to three minutes, keyed by pixels, mode and dimensions. Closing the terminal ends the service.
- [GPU](https://forma-studio-3d.vercel.app/studio/#gpu) sends the selected photo and then the reviewed cutout to the configured remote worker. Choose this only with permission to transfer the image. The independent mask and mesh stages preserve the cutout editor. The worker uses a full TripoSR model, vertex colors and a 256³ extraction grid. Different mesh extraction algorithms can produce different topology.

## Diagnosis and repeatable checks

The original production project had no Vercel functions or production environment variables. The regular page did its own WebAssembly inference. A cold browser transfer reached 24 MB of the first 178 MB model in approximately 18 seconds before deliberate cancellation. The encoder alone is 1,678,054,860 bytes. The GPU notebook's older synchronous /generate handler started a CLI process per request. It was outside the observed browser request path.

Times below are in seconds, measured from photo drop until the viewport contained a selectable mesh, sampled every 300 ms. The test harness used Chromium in a hidden Electron window. Export was verified separately.

| Route | Subject | Mask request | Mesh request | Total to viewport | Triangles |
|---|---|---:|---:|---:|---:|
| Previous Vercel + Windows | Chair | 4.719 | 136.619 | 141.95 | 43,036 |
| Local Studio | Chair | 4.804 | 71.490 | 77.23 | 43,036 |
| Local repeat, cache hit | Chair | 0.017 | 0.010 | 0.35 | 43,036 |
| Updated Vercel + Windows | Chair | 4.830 | 98.469 | 104.40 | 43,036 |
| Updated Vercel + Windows | Shirt | 6.647 | 99.382 | 107.04 | 64,100 |
| Updated Vercel + Windows | Jacket | 5.853 | 93.691 | 100.84 | 78,940 |
| Final Vercel + Windows | Chair | 5.220 | 79.321 | 85.11 | 43,036 |
| Final Vercel + Windows | Shirt | 4.592 | 76.430 | 82.05 | 64,100 |
| Final Vercel + Windows | Jacket | 4.907 | 91.205 | 97.21 | 78,940 |

These timings are individual runs. Memory pressure and system load varied. The baseline and updated Windows chair exports had identical SHA-256 hashes. The three different photos produced distinct binary GLBs, each with a texture. A reused result does not measure fresh inference.

On the regular Vercel page with the existing desktop pack, the chair took 20.91 seconds for the cutout and 281.7 seconds for reconstruction and display. It produced 43,036 triangles. This isolates browser compute cost even when the large model files are already present. All four exported files also decoded independently with Three.js GLTFLoader. The desktop regression suite passed object edits, scene save/restore and demo decoding.

For the updated Windows chair run, the subprocess reported encoder ready at 13.51 s, inference finished at 94.90 s and coloring at 98.04 s. The network and viewport were a small part of that run. The local engine releases native allocations on process exit to protect limited Windows RAM.

The final run paused rendering under the image preview. Each photo triggered one mask request and one mesh request. The earlier and final Windows exports for each input were byte-identical. Fresh JPEG and PNG inputs were read locally. The exported GLBs reloaded separately with one texture each in 410, 259 and 348 ms respectively, including test transport. Run the check with Electron using `docs/verify-glb.cjs` followed by one or more GLB paths.

### Production retest on 24 December 2026

After the Kaggle worker reached readiness, three consecutive photo drops on the public Vercel GPU route completed in Chromium. Each input created one mask and one mesh job. The two request columns include network transfer and polling. Total time ends when the viewport shows a selectable model.

| Input | Mask (s) | Mesh (s) | Total (s) | Exported triangles |
|---|---:|---:|---:|---:|
| Chair | 11.68 | 55.66 | 67.91 | 89,441 |
| Jacket | 15.91 | 11.15 | 28.17 | 160,715 |
| Shirt | 9.43 | 15.00 | 25.24 | 133,168 |

All three exports had distinct SHA-256 hashes and reopened independently in Three.js with one texture each. The shirt matched the earlier successful export. No console errors were recorded. The jacket retained its hanger. Model download alone took 39.00 s for the chair. Network conditions varied, so these timings cannot isolate compression gains. Starting the free GPU session took about five additional minutes. Start it before a demonstration.

### First production GPU trial

The Vercel broker refused an incorrect origin with HTTP 403 and returned HTTP 503 while disconnected. With Kaggle CUDA and ngrok running, a fresh shirt upload took 69.24 s to reach the viewport. The cutout took 28.62 s. The mesh request including transfer took 38.19 s. Of those times, 22.93 s and 32.60 s respectively were spent fetching the two binary responses. Three.js independently opened the 4,996,552-byte exported GLB with 133,168 triangles and one texture.

The chair reached the model download but hit the old 45 s response timeout. After an 82-minute gap in the test log, the jacket could not reach the service. The ngrok endpoint returned ERR_NGROK_3200. These trials do not establish a two-minute service guarantee. The updated client allows 180 s for a binary download. The new worker negotiates lossless gzip for masks and models. Restart the setup cell between jobs to pick up a changed worker revision.

## Backend protocol

Vercel issues an Ed25519 signature scoped to a random ID, expiry and SHA-256 of the job type and PNG. The browser holds only an expiring authorization ticket. The broker checks worker readiness with a six-second timeout and never proxies the image or result. This avoids long-running inference and the [Vercel function payload limits](https://vercel.com/docs/functions/limitations). Model bytes are parsed by GLTFLoader directly. PNG uploads are lossless at the existing maximum 1024-pixel input size.

The worker accepts one active request and rejects additional work with 429. Repeating the same POST with the same ID returns existing state. Signed poll and result requests must use the same ID. DELETE clears the output. Expired entries are purged periodically. Cancellation stops waiting and discards results. A CUDA kernel already executing may run to completion before the slot becomes available.

The hosted demo is public. Job signatures isolate downloads but do not authenticate individual students. Protect a private deployment with access control and rate limits. Never publish private credentials, notebook logs, image files or signed tickets.

Run the controls test with Python, Flask, Pillow and cryptography installed using `python gpu/test_jobs.py`. It verifies the protocol without inferring a model. Use three new inputs to check the actual service after deployment. Confirm mask and mesh status, inspect side and wireframe views, and validate the exported GLB for each input.

## Deploy the job service

1. Use the private Kaggle session with Internet and GPU enabled. Add an ngrok account token to Kaggle Secrets under `NGROK_AUTHTOKEN` and enable it for the notebook. Run [FORMA-Jobs.ipynb](../gpu/FORMA-Jobs.ipynb) in order. Allow time for the initial CUDA build and model download. It uses the [TripoSR API](https://github.com/VAST-AI-Research/TripoSR/blob/main/tsr/system.py) in a persistent Python worker. The older notebook's port 5000 and synchronous /generate API are incompatible. The job service uses port 5051.
2. Wait for `FORMA_MODEL ready` and then `FORMA_READY`. Set the printed HTTPS ngrok origin, with no trailing slash, in Vercel production as `FORMA_GPU_URL`. The signing key `FORMA_JOB_PRIVATE_KEY` is a sensitive server-side base64 PKCS#8 Ed25519 key. This deployment already has a signing key. For a different installation generate a fresh pair, replace the notebook's `FORMA_VERIFY_KEY` with the corresponding 32-byte public key in hex and update both origin allowlists. Keep private keys out of browser assets and notebook outputs.
3. Run `node docs/build-vercel.cjs` in a fresh repository checkout. Deploy the generated dist directory with `vercel deploy --prod` linked to the intended project. The API folder must be present alongside studio. Redeploy after an environment change. Check that /ready on the tunnel returns forma-jobs-1 and that the GPU link processes a new photo.
4. Keep the Kaggle session alive. Free GPU quotas, idle shutdown, tunnel changes and cold starts can interrupt service. Restart the worker and update the URL when needed. A disconnected endpoint returns a visible error. The Windows and browser modes are independent of Kaggle.
