import sys,json,time,resource,unicodedata,wave,re,difflib
import numpy as np, onnxruntime as ort, espeakng_loader
from phonemizer.backend import EspeakBackend
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
OUT='/tmp/tts/out_en'; import os; os.makedirs(OUT,exist_ok=True)
S=["Now you can get your favorite product at a special price.",
"Don't miss the offer. Order now.",
"High quality and elegant design, at a price that suits you.",
"A luxury Emirati fragrance, a touch of elegance that lasts.",
"For a limited time only, ninety-nine dirhams."]
def wav(p,a,sr):
    a=(np.clip(a,-1,1)*32767).astype('<i2')
    with wave.open(p,'wb') as w: w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes(a.tobytes())
res={}
def rss(): return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024
which=sys.argv[1]
if which=='kokoro':
    vocab=json.load(open('/tmp/tts/en/kokoro/tokenizer.json'))['model']['vocab']
    E2M={'a^ɪ':'I','a^ʊ':'W','d^z':'ʣ','d^ʒ':'ʤ','e^ɪ':'A','o^ʊ':'O','ə^ʊ':'Q','s^s':'S','t^s':'ʦ','t^ʃ':'ʧ','ɔ^ɪ':'Y'}
    for mdl in ['model_quantized','model_fp16']:
        t=time.time(); sess=ort.InferenceSession(f'/tmp/tts/en/kokoro/onnx/{mdl}.onnx',providers=['CPUExecutionProvider']); res[mdl+'_load_s']=round(time.time()-t,2)
        if mdl=='model_fp16' and '--fp16' not in sys.argv: continue
        print([ (i.name,i.type) for i in sess.get_inputs()])
        for v,lang in [('af_heart','en-us'),('af_bella','en-us'),('am_michael','en-us'),('am_adam','en-us'),('bf_emma','en-gb'),('bm_george','en-gb')]:
            be=EspeakBackend(lang,preserve_punctuation=True,with_stress=True,tie='^',language_switch='remove-flags')
            vp=np.fromfile(f'/tmp/tts/en/kokoro/voices/{v}.bin',dtype='<f4').reshape(-1,1,256)
            for i,s in enumerate(S):
                ps=be.phonemize([s],strip=False)[0].strip()
                for k in sorted(E2M): ps=ps.replace(k,E2M[k])
                ps=ps.replace('^','').replace('-','')
                ids=[0]+[vocab[c] for c in ps if c in vocab]+[0]
                style=vp[min(len(ids)-2,len(vp)-1)]
                feeds={'input_ids':np.array([ids],dtype=np.int64),'style':style,'speed':np.array([1.0],dtype=np.float32)}
                t=time.time(); a=sess.run(None,feeds)[0].squeeze().astype(np.float32); dt=time.time()-t
                d=len(a)/24000; wav(f'{OUT}/kokoro_{v}_{i+1}.wav',a,24000)
                res[f'{v}_{i+1}']=dict(gen_s=round(dt,2),dur_s=round(d,2),rtf=round(dt/d,3),dropped=[c for c in ps if c not in vocab])
else:
    for name,sub in [('joe','joe/medium/en_US-joe-medium'),('kristin','kristin/medium/en_US-kristin-medium'),('ljspeech','ljspeech/high/en_US-ljspeech-high')]:
        mp=f'/tmp/tts/en/piper/en_US-{name}-{sub.split("-")[-1]}'
        cfg=json.load(open(mp+'.onnx.json')); idm=cfg['phoneme_id_map']; sr=cfg['audio']['sample_rate']
        t=time.time(); sess=ort.InferenceSession(mp+'.onnx',providers=['CPUExecutionProvider']); res[name+'_load_s']=round(time.time()-t,2)
        be=EspeakBackend('en-us',preserve_punctuation=True,with_stress=True)
        inf=cfg['inference']; sc=np.array([inf['noise_scale'],inf['length_scale'],inf['noise_w']],dtype=np.float32)
        for i,s in enumerate(S):
            ph=unicodedata.normalize('NFD',be.phonemize([s],strip=False)[0]).replace('\n',' ')
            ids=[idm['^'][0]]
            for c in ph:
                if c in idm: ids+=[idm[c][0],idm['_'][0]]
            ids.append(idm['$'][0])
            feeds={'input':np.array([ids],dtype=np.int64),'input_lengths':np.array([len(ids)],dtype=np.int64),'scales':sc}
            t=time.time(); a=sess.run(None,feeds)[0].squeeze().astype(np.float32); dt=time.time()-t
            d=len(a)/sr; wav(f'{OUT}/piper_{name}_{i+1}.wav',a,sr)
            res[f'{name}_{i+1}']=dict(gen_s=round(dt,2),dur_s=round(d,2),rtf=round(dt/d,3))
res['peak_rss_mb']=round(rss())
json.dump(res,open(f'{OUT}/{which}.json','w'),indent=1)
for k,v in res.items(): print(k,v)
