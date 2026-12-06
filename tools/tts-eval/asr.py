import glob, json, re, sys, difflib
from faster_whisper import WhisperModel
m=WhisperModel('/tmp/tts/whisper-small',device='cpu',compute_type='int8')
S=["الحين تقدر تحصل على منتجك المفضل بسعر مميز.","لا تفوتون العرض، اطلبوا الحين.","جودة عالية وتصميم أنيق بسعر يناسبك.","عطر إماراتي فاخر، لمسة من الفخامة تدوم.","لفترة محدودة، تسعة وتسعين درهماً فقط."]
def norm(t): 
    t=re.sub(r'[ً-ْـ]','',t); t=re.sub(r'[^\w\s]','',t); t=t.replace('أ','ا').replace('إ','ا').replace('آ','ا').replace('ة','ه').replace('ى','ي'); return t.strip()
import wave, numpy as np
def load(p):
    w=wave.open(p); sr=w.getframerate(); a=np.frombuffer(w.readframes(w.getnframes()),dtype='<i2').astype(np.float32)/32768
    n=int(len(a)*16000/sr); return np.interp(np.linspace(0,len(a)-1,n),np.arange(len(a)),a).astype(np.float32)
rows=[]
for sysn in ['piper_plain','piper_tashkeel','nabra_plain','nabra_tashkeel']:
    for i in range(5):
        seg,_=m.transcribe(load(f'out/{sysn}_{i+1}.wav'),language='ar',beam_size=5,temperature=0)
        t=''.join(s.text for s in seg).strip()
        r=difflib.SequenceMatcher(None,norm(t),norm(S[i])).ratio()
        print(sysn,i+1,round(r,2),'|',t); rows.append((sysn,i+1,round(r,2),t))
json.dump(rows,open('out/asr.json','w'),ensure_ascii=False,indent=1)
