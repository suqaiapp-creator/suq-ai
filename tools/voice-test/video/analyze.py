import json, subprocess, sys, numpy as np, os, glob
from scipy.io import wavfile
VV=os.path.dirname(os.path.abspath(__file__))
def probe(f):
    r=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",f]))
    out={}
    for s in r["streams"]:
        out[s["codec_type"]]={"codec":s["codec_name"],"start":float(s.get("start_time",0)),"dur":float(s.get("duration",0) or 0),"w":s.get("width"),"h":s.get("height"),"fps":s.get("avg_frame_rate"),"sr":s.get("sample_rate"),"pix":s.get("pix_fmt")}
    out["fmt_dur"]=float(r["format"]["duration"]); return out
def wav(f,sr=16000):
    t=f+".wav"; subprocess.run(["ffmpeg","-v","error","-y","-i",f,"-vn","-ac","1","-ar",str(sr),t],check=True)
    r,x=wavfile.read(t); os.unlink(t); return r,x.astype(np.float32)/32768
def rms_db(x): return 20*np.log10(np.sqrt(np.mean(x**2))+1e-9)
def env(x,sr,win=0.02):
    n=int(sr*win); k=len(x)//n; return np.sqrt((x[:k*n].reshape(k,n)**2).mean(1))
if __name__=="__main__":
    for f in sorted(glob.glob(f"{VV}/out/*.mp4")):
        p=probe(f); print(os.path.basename(f), p["video"]["w"],p["video"]["h"],p["video"]["codec"],p["video"]["pix"],"v",round(p["video"]["dur"],2),"a",p.get("audio",{}).get("codec"),round(p.get("audio",{}).get("dur",0),2),"astart",p.get("audio",{}).get("start"),"fmt",round(p["fmt_dur"],2))
