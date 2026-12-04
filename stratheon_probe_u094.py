"""Fixed isolated scientific startup job. Public status only."""
import os,sys,threading,subprocess,tempfile,json,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
state={"status":"starting","stage":"boot"}
def stage(s):
    state["stage"]=s
    print("STRATHEON_BOOT",s,flush=True)
def worker():
    source=os.environ.get("STRATHEON_PRIVATE_U093")
    if not source:
        state.update(status="failed",stage="missing_private_configuration")
        return
    env=dict(os.environ);env.pop("STRATHEON_PRIVATE_U093",None)
    env.update(PYTHONDONTWRITEBYTECODE="1",PIP_NO_COMPILE="1",PIP_NO_CACHE_DIR="1",OPENBLAS_NUM_THREADS="1",OMP_NUM_THREADS="1",MKL_NUM_THREADS="1")
    try:
        # Dependencies are normally installed at build time; a bounded fallback
        # installs only missing or incompatible pinned wheels, without bytecode compilation.
        for module,package,version in [("numpy","numpy","2.5.5"),("scipy","scipy","1.18.1"),("PIL","pillow","13.0.0")]:
            stage("check_"+module)
            check=[sys.executable,"-B","-c",f"import {module} as m; assert m.__version__ == {version!r}; print(m.__version__)"]
            if subprocess.run(check,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=40).returncode:
                stage("install_"+module)
                subprocess.run([sys.executable,"-B","-m","pip","install","--disable-pip-version-check","--no-compile","--no-cache-dir","--only-binary=:all:","--no-deps",package+"=="+version],env=env,check=True,timeout=180)
                subprocess.run(check,env=env,check=True,timeout=40)
            stage("ready_"+module)
        stage("dependencies_ready")
        state["status"]="running"
        with tempfile.TemporaryDirectory(prefix="private_job_") as d:
            p=os.path.join(d,"job.py")
            fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(fd,"w",encoding="utf-8") as f:f.write(source)
            subprocess.run([sys.executable,"-B","-c","import ast,sys; ast.parse(open(sys.argv[1],encoding='utf-8').read())",p],env=env,check=True,timeout=30)
            stage("science_start")
            result=subprocess.run([sys.executable,"-B","-u",p],env=env,timeout=1200)
        state.update(status="complete" if result.returncode==0 else "failed",stage="science_exit",exit_code=result.returncode)
        print("STRATHEON_EXIT",result.returncode,flush=True)
    except Exception as e:
        state.update(status="failed",error=type(e).__name__)
        print("STRATHEON_BOOT_ERROR",state["stage"],type(e).__name__,flush=True)
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ("/","/health"):
            self.send_error(404);return
        body=json.dumps(state).encode()
        self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
    def do_HEAD(self):
        self.send_response(200);self.end_headers()
if __name__=="__main__":
    threading.Thread(target=worker,daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0",int(os.environ.get("PORT","10000"))),Handler).serve_forever()
