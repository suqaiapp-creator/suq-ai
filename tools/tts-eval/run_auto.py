import os, sys, time, json, resource, unicodedata, re, wave
import numpy as np, onnxruntime as ort
import espeakng_loader
from phonemizer.backend import EspeakBackend
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path())
EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
OUT='/tmp/tts/out_auto'; __import__('os').makedirs(OUT,exist_ok=True)
S=[
 "الحين تقدر تحصل على منتجك المفضل بسعر مميز.",
 "لا تفوتون العرض، اطلبوا الحين.",
 "جودة عالية وتصميم أنيق بسعر يناسبك.",
 "عطر إماراتي فاخر، لمسة من الفخامة تدوم.",
 "لفترة محدودة، تسعة وتسعين درهماً فقط.",
]
# hand-diacritized (MSA-style) variants, written by me, for Nabra which needs tashkeel
SD=[
 "الْآنَ تَقْدِرُ أَنْ تَحْصُلَ عَلَى مُنْتَجِكَ الْمُفَضَّلِ بِسِعْرٍ مُمَيَّزٍ.",
 "لَا تُفَوِّتُوا الْعَرْضَ، اطْلُبُوا الْآنَ.",
 "جَوْدَةٌ عَالِيَةٌ وَتَصْمِيمٌ أَنِيقٌ بِسِعْرٍ يُنَاسِبُكَ.",
 "عِطْرٌ إِمَارَاتِيٌّ فَاخِرٌ، لَمْسَةٌ مِنَ الْفَخَامَةِ تَدُومُ.",
 "لِفَتْرَةٍ مَحْدُودَةٍ، تِسْعَةٌ وَتِسْعُونَ دِرْهَمًا فَقَطْ.",
]
SD=__import__('json').load(open('/tmp/tts/tash/out.json'))
def wav(path, a, sr):
    a=np.clip(a,-1,1); p=(a*32767).astype('<i2')
    with wave.open(path,'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(p.tobytes())
def rss(): return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024
res={}
which=sys.argv[1]
if which=='piper':
    cfg=json.load(open('/tmp/tts/piper/arabic-emirati-female-model.onnx.json')); idm=cfg['phoneme_id_map']
    t0=time.time(); sess=ort.InferenceSession('/tmp/tts/piper/arabic-emirati-female-model.onnx',providers=['CPUExecutionProvider']); load=time.time()-t0
    print('inputs',[(i.name,i.shape,i.type) for i in sess.get_inputs()])
    be=EspeakBackend('ar',preserve_punctuation=True,with_stress=True)
    def run(text,tag,i):
        ph=be.phonemize([text],strip=False)[0]; ph=unicodedata.normalize('NFD',ph).replace('\n',' ')
        ids=[idm['^'][0]]
        for c in ph:
            if c in idm: ids+= [idm[c][0], idm['_'][0]]
        ids.append(idm['$'][0])
        feeds={'input':np.array([ids],dtype=np.int64),'input_lengths':np.array([len(ids)],dtype=np.int64),'scales':np.array([0.667,1.0,0.8],dtype=np.float32)}
        t=time.time(); a=sess.run(None,feeds)[0].squeeze().astype(np.float32); dt=time.time()-t
        d=len(a)/22050; wav(f'{OUT}/piper_{tag}_{i+1}.wav',a,22050)
        return dict(ph=ph,gen_s=round(dt,3),dur_s=round(d,2),rtf=round(dt/d,3),unknown=[c for c in ph if c not in idm])
    res['load_s']=round(load,2)
    for i,s in enumerate(S): res[f'plain_{i+1}']=run(s,'plain',i)
    for i,s in enumerate(SD): res[f'tashkeel_{i+1}']=run(s,'tashkeel',i)
else:
    dt=sys.argv[2] if len(sys.argv)>2 else 'model_fp16'
    sys.path.insert(0,'/tmp/tts/nabra'); import arabic_g2p as g
    vocab=json.load(open('/tmp/tts/nabra/config.json'))['vocab']; vocab.update(g.EXTRA_SYMBOLS)
    voice=np.fromfile('/tmp/tts/nabra/voices/af_msa.bin',dtype='<f4').reshape(-1,256)
    t0=time.time(); sess=ort.InferenceSession(f'/tmp/tts/nabra/onnx/{dt}.onnx',providers=['CPUExecutionProvider']); load=time.time()-t0
    be=EspeakBackend('ar',preserve_punctuation=True,with_stress=True,tie='^',language_switch='remove-flags')
    E2M={'a^ɪ':'I','a^ʊ':'W','d^z':'ʣ','d^ʒ':'ʤ','e^ɪ':'A','o^ʊ':'O','ə^ʊ':'Q','s^s':'S','t^s':'ʦ','t^ʃ':'ʧ','ɔ^ɪ':'Y'}
    def run(text,tag,i):
        ps=be.phonemize([text],strip=False)[0].strip()
        for k in sorted(E2M): ps=ps.replace(k,E2M[k])
        ps=ps.replace('^','').replace('-','')
        ps=g.clean_phonemes(ps)
        ids=[0]+[vocab[c] for c in ps if c in vocab]+[0]
        style=voice[min(len(ps)-1,len(voice)-1)][None]
        feeds={'input_ids':np.array([ids],dtype=np.int64),'style':style.astype(np.float32),'speed':np.array([1.0],dtype=np.float32)}
        t=time.time(); a=sess.run(None,feeds)[0].squeeze().astype(np.float32); d_=time.time()-t
        d=len(a)/24000; wav(f'{OUT}/nabra_{tag}_{i+1}.wav',a,24000)
        return dict(ph=ps,gen_s=round(d_,3),dur_s=round(d,2),rtf=round(d_/d,3),dropped=[c for c in ps if c not in vocab])
    res['load_s']=round(load,2); res['dtype']=dt
    for i,s in enumerate(S): res[f'plain_{i+1}']=run(s,'plain',i)
    for i,s in enumerate(SD): res[f'tashkeel_{i+1}']=run(s,'tashkeel',i)
res['peak_rss_mb']=round(rss(),0)
json.dump(res,open(f'{OUT}/{which}_{sys.argv[2] if len(sys.argv)>2 else ""}.json','w'),ensure_ascii=False,indent=1)
for k,v in res.items(): print(k,v if not isinstance(v,dict) else {x:v[x] for x in v if x!='ph'}, '\n   ', v.get('ph') if isinstance(v,dict) else '')
