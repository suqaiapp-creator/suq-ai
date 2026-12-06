import sys,json,unicodedata,numpy as np
sys.argv=['x','none']
exec(open('/tmp/tts/scripts/run.py').read().split("which=sys.argv[1]")[0])
sys.path.insert(0,'/tmp/tts/nabra'); import arabic_g2p as g
out={}
cfg=json.load(open('/tmp/tts/piper/arabic-emirati-female-model.onnx.json')); idm=cfg['phoneme_id_map']
be=EspeakBackend('ar',preserve_punctuation=True,with_stress=True)
P=[]
for s in S:
    ph=unicodedata.normalize('NFD',be.phonemize([s],strip=False)[0]).replace('\n',' ')
    ids=[idm['^'][0]]
    for c in ph:
        if c in idm: ids+=[idm[c][0],0]
    ids.append(idm['$'][0]); P.append(ids)
out['piper']=P
vocab=json.load(open('/tmp/tts/nabra/config.json'))['vocab']; vocab.update(g.EXTRA_SYMBOLS)
voice=np.fromfile('/tmp/tts/nabra/voices/af_msa.bin',dtype='<f4').reshape(-1,256)
be2=EspeakBackend('ar',preserve_punctuation=True,with_stress=True,tie='^',language_switch='remove-flags')
E2M={'a^ɪ':'I','a^ʊ':'W','d^z':'ʣ','d^ʒ':'ʤ','e^ɪ':'A','o^ʊ':'O','ə^ʊ':'Q','s^s':'S','t^s':'ʦ','t^ʃ':'ʧ','ɔ^ɪ':'Y'}
N=[]
for s in SD:
    ps=be2.phonemize([s],strip=False)[0].strip()
    for k in sorted(E2M): ps=ps.replace(k,E2M[k])
    ps=g.clean_phonemes(ps.replace('^','').replace('-',''))
    N.append(dict(ids=[0]+[vocab[c] for c in ps if c in vocab]+[0],style=voice[len(ps)-1].tolist()))
out['nabra']=N
json.dump(out,open('/tmp/tts/web/ids.json','w'))
print('ok')
