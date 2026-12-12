import glob,re,difflib,json,wave,numpy as np
from faster_whisper import WhisperModel
m=WhisperModel('/tmp/tts/whisper-small',device='cpu',compute_type='int8')
S=["Now you can get your favorite product at a special price.","Don't miss the offer. Order now.","High quality and elegant design, at a price that suits you.","A luxury Emirati fragrance, a touch of elegance that lasts.","For a limited time only, ninety-nine dirhams."]
def norm(t): return re.sub(r'[^a-z0-9 ]','',t.lower().replace('99','ninety nine').replace('-',' ')).strip()
def load(p):
    w=wave.open(p); sr=w.getframerate(); a=np.frombuffer(w.readframes(w.getnframes()),'<i2').astype(np.float32)/32768
    n=int(len(a)*16000/sr); return np.interp(np.linspace(0,len(a)-1,n),np.arange(len(a)),a).astype(np.float32)
voices=sorted({re.sub(r'_\d\.wav','',f.split('/')[-1]) for f in glob.glob('out_en/*.wav')})
R={}
for v in voices:
    sc=[]
    for i in range(5):
        seg,_=m.transcribe(load(f'out_en/{v}_{i+1}.wav'),language='en',beam_size=5,temperature=0)
        t=''.join(s.text for s in seg); sc.append(round(difflib.SequenceMatcher(None,norm(t),norm(S[i])).ratio(),2))
    R[v]=sc; print(v,sc,round(sum(sc)/5,2))
json.dump(R,open('out_en/asr.json','w'))
