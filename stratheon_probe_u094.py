"""Bounded public-data connectivity diagnostic. No gateway/proxy, no private data."""
import os, json, hashlib, threading, urllib.request, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
BASE = "https://dl.ash2txt.org/fragments/Frag3/PHercParis1Fr34.volpkg/working/54keV_exposed_surface/"
CAP = 65536
TARGETS = ("config.json", "mask.png", "surface_volume/32.tif")
report = {"state":"pending","results":[],"max_sample_bytes":CAP*len(TARGETS)}
def probe():
    rows = []
    for path in TARGETS:
        item = {"path":path}
        try:
            req = urllib.request.Request(BASE+path, headers={"Range":"bytes=0-65535","Accept-Encoding":"identity","User-Agent":"NOVAMATRA-public-data-probe/1.0"})
            with urllib.request.urlopen(req,timeout=20) as res:
                data = res.read(CAP)
                item.update(status=res.status,final_url=res.geturl(),sample_bytes=len(data),sha256_sample=hashlib.sha256(data).hexdigest(),magic_hex=data[:16].hex(),content_range=res.headers.get("Content-Range"),content_type=res.headers.get("Content-Type"),content_length=res.headers.get("Content-Length"))
        except Exception as e:
            item["error"] = repr(e)
        rows.append(item)
        print("U094_PROBE "+json.dumps(item),flush=True)
    report.update(state="complete",results=rows)
    print("U094_REPORT "+json.dumps(report),flush=True)
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ("/","/health","/report"):
            self.send_error(404); return
        data=json.dumps(report if self.path=="/report" else {"status":"ok","probe":report["state"]}).encode()
        self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
if __name__=="__main__":
    threading.Thread(target=probe,daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0",int(os.environ.get("PORT","10000"))),Handler).serve_forever()
