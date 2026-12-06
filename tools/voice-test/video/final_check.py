import json,glob,os,numpy as np
from analyze import probe, wav, rms_db
rows=[]; bad=[]
for f in sorted(glob.glob(f"{VV if False else os.path.dirname(os.path.abspath(__file__))}/out/fin_*.mp4")):
    n=os.path.basename(f)[:-4]; j=json.load(open(f+".json")); p=probe(f); rep=j["rep"]["report"]
    used=[r for r in rep if "start" in r]; dropped=[r["id"] for r in rep if r.get("action")=="dropped"]
    over=[(a["id"],b["id"]) for a,b in zip(used,used[1:]) if a["end"]>b["start"]-0.1]
    maxrate=max([r["rate"] for r in used] or [1]); endmax=max([r["end"] for r in used] or [0]); D=j["sec"]
    sr,x=wav(f,16000); vdur=p["video"]["dur"]; adur=p["audio"]["dur"]
    # الصوت غير صامت ونهاية الكلام قبل نهاية الفيديو
    ok_audio=rms_db(x)>-45; ok_end=endmax<=D-0.04; ok_len=abs(vdur-adur)<0.2
    ids=[r["id"] for r in used]
    rows.append((n,f'{p["video"]["w"]}x{p["video"]["h"]}',round(vdur,1),p["audio"]["codec"],ids,dropped,round(maxrate,2),round(endmax,2),ok_audio,ok_end,ok_len,not over))
    if not (ok_audio and ok_end and ok_len and not over and maxrate<=1.15): bad.append(n)
for r in rows: print(r)
print("PROBLEMS:",bad)
