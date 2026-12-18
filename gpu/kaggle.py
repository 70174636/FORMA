# Start once after the existing TripoSR environment setup. No CLI process per job.
import os, sys, time, threading
from pathlib import Path
import numpy as np
import torch
from PIL import Image
from werkzeug.serving import make_server
from jobs import create_app
sys.path.insert(0, "/kaggle/working/TripoSR")
from tsr.system import TSR
import onnxruntime as ort
from huggingface_hub import hf_hub_download

if not torch.cuda.is_available():
    raise RuntimeError("Enable a Kaggle GPU before starting FORMA")
public_key=os.environ["FORMA_VERIFY_KEY"]
start=time.monotonic()
model=TSR.from_pretrained(os.environ.get("FORMA_MODEL_PATH","stabilityai/TripoSR"),
    config_name="config.yaml",weight_name="model.ckpt")
model.renderer.set_chunk_size(8192)
model=model.eval().to("cuda:0")
mask_path=hf_hub_download("jellybox/isnet-general-use","isnet-general-use_1024.onnx",
                            revision="bc3706ce4ee38a3db2c3c58082a92582fcdfcfdc")
mask_session=ort.InferenceSession(mask_path,providers=["CPUExecutionProvider"])
print("Models loaded",round(time.monotonic()-start,2),torch.cuda.get_device_name(0))

@torch.inference_mode()
def infer(image,kind,stage):
    alpha=image.getchannel("A")
    if kind=="mask":
        if (np.asarray(alpha)<32).mean()>.03:
            return alpha.tobytes()
        rgb=np.asarray(image.convert("RGB").resize((1024,1024)),dtype=np.float32)
        x=(rgb/max(rgb.max(),1)-.5).transpose(2,0,1)[None].astype(np.float32)
        y=mask_session.run(None,{mask_session.get_inputs()[0].name:x})[0].squeeze()
        y=(y-y.min())/max(float(np.ptp(y)),1e-6)
        return Image.fromarray((np.clip((y-.18)/.64,0,1)*255).astype(np.uint8)).resize(image.size).tobytes()
    box=alpha.point(lambda x:255 if x>=128 else 0).getbbox()
    if not box:
        raise ValueError("Empty cutout")
    crop=image.crop(box)
    size=round(max(crop.size)/.85)
    square=Image.new("RGB",(size,size),(128,128,128))
    square.paste(crop,((size-crop.width)//2,(size-crop.height)//2),crop.getchannel("A"))
    stage("generating")
    code=model([square],device="cuda:0")
    mesh=model.extract_mesh(code,has_vertex_color=True,resolution=256)[0]
    stage("encoding")
    return mesh.export(file_type="glb")

server=make_server("127.0.0.1",5051,create_app(infer,public_key),threaded=True)
print("FORMA_MODEL ready",flush=True)
server.serve_forever()

