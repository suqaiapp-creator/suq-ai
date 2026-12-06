import subprocess, re, json, sys, numpy as np
def scenes(f):
    out=subprocess.run(["ffmpeg","-v","info","-i",f,"-vf","select='gte(scene,0)',metadata=print:key=lavfi.scene_score","-an","-f","null","-"],capture_output=True,text=True).stderr
    pts=[float(x) for x in re.findall(r"pts_time:([0-9.]+)",out)]; sc=[float(x) for x in re.findall(r"scene_score=([0-9.]+)",out)]
    return np.array(pts[:len(sc)]),np.array(sc[:len(pts)])
exp=json.loads(sys.argv[2]); f=sys.argv[1]
t,s=scenes(f); res=[]
for name,e in exp:
    m=(t>e-0.45)&(t<e+0.45)
    if m.sum(): i=np.argmax(np.where(m,s,-1)); res.append((name,e,round(float(t[i]),3),round(float(s[i]),2)))
print(f.split('/')[-1],"visual cut: expected -> detected", [(a,b,c) for a,b,c,d in res], "mean offset", round(float(np.mean([c-b for a,b,c,d in res])),3))
