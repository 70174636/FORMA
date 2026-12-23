"""Prepare a separate private notebook or request one bounded evaluation session."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

slug = "zhaulusi/forma-evaluation-gpu"


def prepare(folder):
    meta = dict(id=slug, title="FORMA Evaluation GPU", code_file="worker.ipynb",
                language="python", kernel_type="notebook", is_private=True,
                enable_gpu=True, enable_internet=True)
    book = json.loads(Path(__file__).with_name("FORMA-Jobs.ipynb").read_bytes())
    book["cells"][1]["source"].extend([
        "if not forma_tunnel: raise RuntimeError('No active tunnel')\n",
        "try:\n",
        "    for _ in range(90):\n",
        "        if forma_agent.poll() is not None or forma_worker.poll() is not None: break\n",
        "        time.sleep(10)\n",
        "finally:\n",
        "    forma_agent.terminate()\n",
        "    forma_worker.terminate()\n",
        "    (base/'agent.log').unlink(missing_ok=True)\n",
        "    (base/'worker.log').unlink(missing_ok=True)\n",
    ])
    compile("".join(book["cells"][1]["source"]), "worker", "exec")
    (folder / "kernel-metadata.json").write_text(json.dumps(meta))
    (folder / "worker.ipynb").write_text(json.dumps(book))


def main(mode):
    if mode not in ("prepare", "start") or not os.getenv("KAGGLE_API_TOKEN"):
        raise SystemExit("Check mode and KAGGLE_API_TOKEN")
    with tempfile.TemporaryDirectory() as tmp:
        prepare(Path(tmp))
        args = ["kaggle", "kernels", "push", "-p", tmp]
        if mode == "prepare":
            args.append("--no-run")
        else:
            status = subprocess.check_output(["kaggle", "kernels", "status", slug], text=True).lower()
            if any(s in status for s in ("running", "queued", "starting", "pending")):
                print("GPU run already requested")
                return
            args.extend(["--accelerator", "NvidiaTeslaT4"])
        subprocess.run(args, check=True)


if __name__ == "__main__":
    main(sys.argv[1])
