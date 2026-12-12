import sys,json,numpy as np
exec(open('/tmp/tts/scripts/en.py').read().split("res={}")[0])
vocab=json.load(open('/tmp/tts/en/kokoro/tokenizer.json'))['model']['vocab']
E2M={'a^ɪ':'I','a^ʊ':'W','d^z':'ʣ','d^ʒ':'ʤ','e^ɪ':'A','o^ʊ':'O','ə^ʊ':'Q','s^s':'S','t^s':'ʦ','t^ʃ':'ʧ','ɔ^ɪ':'Y'}
be=EspeakBackend('en-us',preserve_punctuation=True,with_stress=True,tie='^',language_switch='remove-flags')
vp=np.fromfile('/tmp/tts/en/kokoro/voices/af_heart.bin',dtype='<f4').reshape(-1,1,256)
o=[]
for s in S:
    ps=be.phonemize([s],strip=False)[0].strip()
    for k in sorted(E2M): ps=ps.replace(k,E2M[k])
    ids=[0]+[vocab[c] for c in ps.replace('^','').replace('-','') if c in vocab]+[0]
    o.append(dict(ids=ids,style=vp[min(len(ids)-2,len(vp)-1)][0].tolist()))
json.dump(o,open('/tmp/tts/web/kids.json','w'))
