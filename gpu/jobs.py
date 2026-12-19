"""Single-worker Flask service for a private Kaggle session."""
import gzip, hashlib, io, threading, time, logging
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from flask import Flask, request, jsonify, Response

ORIGIN = "https://forma-studio-3d.vercel.app"
def create_app(engine, public_key):
    verifier=Ed25519PublicKey.from_public_bytes(bytes.fromhex(public_key))
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024
    pool = ThreadPoolExecutor(max_workers=1)
    lock, jobs, active = threading.RLock(), {}, set()

    @app.after_request
    def headers(r):
        if request.headers.get("Origin") == ORIGIN:
            r.headers.update({"Access-Control-Allow-Origin":ORIGIN,
                "Access-Control-Allow-Headers":"Authorization,Content-Type,ngrok-skip-browser-warning",
                "Access-Control-Allow-Methods":"GET,POST,DELETE,OPTIONS",
                "Access-Control-Max-Age":"300","Vary":"Origin"})
        r.headers["Cache-Control"]="no-store"
        return r

    @app.get("/ready")
    def ready():
        return jsonify(protocol="forma-jobs-1")

    def work(uid, job, image, kind):
        then=time.monotonic()
        try:
            def stage(name):
                with lock:
                    if job["state"]=="cancelled":
                        raise InterruptedError
                    job["state"]=name
                print(uid,name,round(time.monotonic()-then,3),flush=True)
            stage("processing")
            with Image.open(io.BytesIO(image), formats=["PNG"]) as im:
                if max(im.size)>1024 or min(im.size)<2:
                    raise ValueError("Invalid dimensions")
                result=engine(im.convert("RGBA"),kind,stage)
            with lock:
                if job["state"]!="cancelled":
                    job.update(state="complete",result=result)
            print(uid,"finished",round(time.monotonic()-then,3),len(result),flush=True)
        except InterruptedError:
            pass
        except Exception:
            logging.exception("Generation failed %s",uid)
            with lock:
                if job["state"]!="cancelled":
                    job["state"]="failed"
        finally:
            with lock:
                active.discard(uid)

    def purge():
        with lock:
            for key in list(jobs):
                if jobs[key]["exp"]<=time.time():
                    jobs.pop(key)
    def cleanup():
        while True:
            time.sleep(30)
            purge()
    threading.Thread(target=cleanup,daemon=True).start()

    @app.route("/jobs/<uuid:ident>",methods=["GET","POST","DELETE"])
    @app.get("/jobs/<uuid:ident>/result")
    def handle(ident):
        uid=str(ident)
        try:
            payload,sig=request.headers.get("Authorization","").removeprefix("Bearer ").rsplit(".",1)
            token_id,exp,digest=payload.split(".")
            verifier.verify(bytes.fromhex(sig),payload.encode())
            if token_id!=uid or int(exp)<=time.time():
                raise ValueError
        except (ValueError,TypeError,InvalidSignature):
            return "",403
        if request.method=="POST":
            kind=request.args.get("kind")
            if kind not in ("mask","mesh") or request.mimetype!="image/png":
                return "",400
            data=request.get_data(cache=False)
            if hashlib.sha256(kind.encode()+data).hexdigest()!=digest:
                return "",403
        with lock:
            purge()
            job=jobs.get(uid)
            if request.method=="POST" and job is None:
                if active or len(jobs)>=100:
                    return "",429
                job=jobs[uid]=dict(state="queued",exp=int(exp),digest=digest,kind=kind)
                active.add(uid)
                pool.submit(work,uid,job,data,kind)
            if not job or job["digest"]!=digest:
                return "",404
            if request.method=="DELETE":
                job["state"]="cancelled"
                job.pop("result",None)
                return "",204
            if request.path.endswith("/result"):
                if job["state"]!="complete":
                    return "",409
                payload=job["result"]
                headers={"Vary":"Accept-Encoding"}
                if request.accept_encodings["gzip"]>0:
                    payload=gzip.compress(payload,compresslevel=2)
                    headers["Content-Encoding"]="gzip"
                return Response(payload,headers=headers,mimetype="model/gltf-binary" if job["kind"]=="mesh" else "application/octet-stream")
            return jsonify(state=job["state"])
    return app

