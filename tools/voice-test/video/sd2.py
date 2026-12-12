import json, numpy as np
from analyze import wav, rms_db, VV
def L(n): sr,x=wav(f"{VV}/out/{n}.mp4",16000); return sr,x,json.load(open(f"{VV}/out/{n}.mp4.json"))
for lang in ("ar","en"):
    print("==",lang)
    for r in (1,):
        sr,V,j=L(f"u_{lang}_voiceonly"); n=int(0.02*sr); k=len(V)//n; e=np.sqrt((V[:k*n].reshape(k,n)**2).mean(1)); thr=e.max()*0.08; errs=[]
        for c in j["clips"]:
            s=int(max(0,c["start"]-0.15)/0.02); w=e[s:s+40]; i=np.where(w>thr)[0]
            if len(i): errs.append((s+i[0])*0.02-c["start"])
        print(f" run{r} voice onset - scheduled: {[round(float(x),3) for x in errs]} mean {np.mean(errs):+.3f}s")
    _,M,_=L(f"u_{lang}_musiconly"); _,D,dj=L(f"u_{lang}_duckprobe"); clips=dj["clips"]
    n=min(len(M),len(D)); M=M[:n]; D=D[:n]
    sp=np.zeros(n,bool)
    for c in clips: sp[int((c["start"]+0.3)*sr):int((c["end"]-0.1)*sr)]=True   # داخل الكلام بعد انحدار الخفض
    gap=np.zeros(n,bool)
    for a,b in zip([0.0]+[c["end"]+0.8 for c in clips],[c["start"]-0.3 for c in clips]+[10]):
        if b>a+0.3 and a>=1.0: gap[int(a*sr):int(b*sr)]=True
    print(f" music during speech vs music-only: {rms_db(D[sp])-rms_db(M[sp]):+.1f} dB (design 0.22 → -13.2 dB);  in gaps: {rms_db(D[gap])-rms_db(M[gap]):+.1f} dB (design 0)")
