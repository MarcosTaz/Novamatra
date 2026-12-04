"""Administrative, fixed startup job. No network proxy, code uploads or public result endpoints."""
import os,sys,threading,subprocess,tempfile,json
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
state={"status":"starting"}
def worker():
    source=os.environ.get("STRATHEON_PRIVATE_U093")
    if not source:
        state["status"]="missing_private_configuration"
        return
    try:
        # Dependencies only; no proprietary code in this public branch.
        subprocess.run([sys.executable,"-m","pip","install","--disable-pip-version-check","--only-binary=:all:","numpy","scipy","pillow"],check=True,timeout=240)
        state["status"]="running"
        with tempfile.TemporaryDirectory(prefix="private_job_") as d:
            p=os.path.join(d,"job.py")
            fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(fd,"w",encoding="utf-8") as f:f.write(source)
            env=dict(os.environ);env.pop("STRATHEON_PRIVATE_U093",None)
            result=subprocess.run([sys.executable,"-u",p],env=env,timeout=1200)
        state["status"]="complete" if result.returncode==0 else "failed"
        print("U093_EXIT",result.returncode,flush=True)
    except Exception as e:
        state["status"]="failed"
        print("U093_BOOT_ERROR",type(e).__name__,flush=True)
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ("/","/health"):
            self.send_error(404);return
        body=json.dumps(state).encode()
        self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
    def do_HEAD(self):
        self.send_response(200);self.end_headers()
if __name__=="__main__":
    threading.Thread(target=worker,daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0",int(os.environ.get("PORT","10000"))),Handler).serve_forever()
