import json,re,difflib,numpy as np,collections,sys
from faster_whisper import WhisperModel
m=WhisperModel('/tmp/tts/whisper-small',device='cpu',compute_type='int8')
def na(t): t=re.sub(r'[ً-ْـ]','',t); t=re.sub(r'[^\w\s]','',t); return t.replace('أ','ا').replace('إ','ا').replace('آ','ا').replace('ة','ه').replace('ى','ي').strip()
d=json.load(open(sys.argv[1])); sc=collections.defaultdict(list); rows=collections.defaultdict(list)
for r in d:
    x=np.array(r["pcm"],dtype=np.float32)/32768; sr=r["sr"]; n=int(len(x)*16000/sr); y=np.interp(np.linspace(0,len(x)-1,n),np.arange(len(x)),x).astype(np.float32)
    seg,_=m.transcribe(y,language='ar',beam_size=5,temperature=0); t=''.join(s.text for s in seg)
    s=difflib.SequenceMatcher(None,na(t),na(r["text"])).ratio(); sc[r["var"]].append(s); rows[r["text"]].append((r["var"],round(s,2),t))
for k,v in sc.items(): print(f"{k:10s} mean {np.mean(v):.3f} min {np.min(v):.2f} n={len(v)}")
json.dump(rows,open(sys.argv[1]+".rows.json","w"),ensure_ascii=False)
