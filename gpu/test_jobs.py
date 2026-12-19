"""Exercise HTTP controls only. No inference or generated mesh is simulated."""
import hashlib, io, threading, time, uuid, unittest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from PIL import Image
from jobs import ORIGIN, create_app

class Controls(unittest.TestCase):
    def setUp(self):
        self.secret=Ed25519PrivateKey.generate()
        self.calls=0
        self.done=threading.Event()
        def alpha(image,kind,stage):
            self.calls+=1
            self.done.wait(4)
            return image.getchannel("A").tobytes()
        self.client=create_app(alpha,self.secret.public_key().public_bytes_raw().hex()).test_client()
        output=io.BytesIO()
        Image.new("RGBA",(4,4),(25,50,100,128)).save(output,format="PNG")
        self.data=output.getvalue()

    def request_info(self, seconds=30):
        uid=str(uuid.uuid4())
        sha=hashlib.sha256(b'mask'+self.data).hexdigest()
        text=f"{uid}.{int(time.time())+seconds}.{sha}"
        sig=self.secret.sign(text.encode()).hex()
        return "/jobs/"+uid,{"Authorization":"Bearer "+text+"."+sig,"Origin":ORIGIN}

    def post(self,url,headers):
        return self.client.post(url+"?kind=mask",headers=headers,data=self.data,content_type="image/png")

    def test_flow(self):
        c=self.client
        url,headers=self.request_info()
        self.assertEqual(c.get(url).status_code,403)
        self.assertEqual(self.post(*self.request_info(-60)).status_code,403)
        self.assertEqual(c.post(url+"?kind=mesh",headers=headers,data=self.data,content_type="image/png").status_code,403)
        self.assertEqual(c.options(url,headers=headers).headers["Access-Control-Allow-Origin"],ORIGIN)
        self.assertNotIn("Access-Control-Allow-Origin",c.options(url,headers={"Origin":"https://other.example"}).headers)
        self.assertEqual(self.post(url,headers).status_code,200)
        self.assertEqual(self.post(url,headers).status_code,200)
        self.assertEqual(self.post(*self.request_info()).status_code,429)
        self.assertEqual(c.get(url+"/result",headers=headers).status_code,409)
        self.done.set()
        for _ in range(100):
            if c.get(url,headers=headers).json["state"]=="complete":
                break
            time.sleep(.01)
        self.assertEqual(self.calls,1)
        self.assertEqual(c.get(url+"/result",headers=headers).data,bytes([128])*16)
        import gzip
        zipped=c.get(url+"/result",headers={**headers,"Accept-Encoding":"gzip"})
        self.assertEqual(zipped.headers["Content-Encoding"],"gzip")
        self.assertEqual(gzip.decompress(zipped.data),bytes([128])*16)
        self.assertEqual(c.delete(url,headers=headers).status_code,204)
        self.assertEqual(c.get(url+"/result",headers=headers).status_code,409)
        self.assertEqual(c.get(url+"/result",headers=self.request_info()[1]).status_code,403)

if __name__=="__main__":
    unittest.main()

