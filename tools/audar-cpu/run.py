"""Audar-TTS-V1-Flash on CPU: llama-server (GGUF) + NeuCodec ONNX encoder/decoder. No torch, no paid service."""
import json,re,time,sys,os,urllib.request,numpy as np,resource
from scipy.io import wavfile
import scipy.signal as sg, onnxruntime as ort
sys.path.insert(0,'/tmp/vo'); import synth
URL='http://127.0.0.1:8099'
def post(p,d,t=600):
    r=urllib.request.Request(URL+p,json.dumps(d).encode(),{'Content-Type':'application/json'}); return json.load(urllib.request.urlopen(r,timeout=t))
def load16(f):
    sr,a=wavfile.read(f); a=a.astype(np.float32); a=a/32768 if a.dtype!=np.float32 or abs(a).max()>2 else a
    if a.ndim>1: a=a.mean(1)
    return sg.resample_poly(a,16000,sr).astype(np.float32)[:16000*15]
_e={}
def enc():
    if 'e' not in _e: _e['e']=ort.InferenceSession('/tmp/au/enc.onnx',providers=['CPUExecutionProvider'])
    return _e['e']
def dec():
    if 'd' not in _e: _e['d']=ort.InferenceSession('/tmp/au/dec8.onnx',providers=['CPUExecutionProvider'])
    return _e['d']
def ref_codes(f):
    a=load16(f)[None,None,:]; return enc().run(None,{'audio':a})[0].reshape(-1).tolist()
def tok(s): return post('/tokenize',{'content':s,'parse_special':True,'add_special':False})['tokens']
CAPS=json.load(open('/tmp/au/captions.json'))
_r={}
def reference(voice):
    if voice not in _r:
        txt=re.sub(r'\[[^\]]+\]','',CAPS[f'demo_{voice}']['ar']).strip(); c=ref_codes(f'/tmp/au/demo_{voice}_ar.wav')
        _r[voice]=(txt,''.join(f'<|speech_{x}|>' for x in c))
    return _r[voice]
_sp={}
def speech_base():
    if 'b' not in _sp: _sp['b']=tok('<|speech_0|>')[0]; _sp['e']=tok('<|TARGET_CODES_END|>')[0]
    return _sp['b'],_sp['e']
def synth_line(voice,text,temp=0.7,seed=7):
    txt,r=reference(voice); b,tce=speech_base()
    prompt=("user: Convert the text to speech:"f"<|REF_TEXT_START|>{txt}<|REF_TEXT_END|>"f"<|REF_SPEECH_START|>{r}<|REF_SPEECH_END|>"f"<|TARGET_TEXT_START|>{text}<|TARGET_TEXT_END|>""\nassistant:<|TARGET_CODES_START|>")
    t0=time.time(); body={'prompt':tok(prompt),'n_predict':900,'temperature':temp,'top_k':40,'top_p':0.9,'repeat_penalty':1.1,'seed':seed,'return_tokens':True,'cache_prompt':True,'stream':True}
    rq=urllib.request.Request(URL+'/completion',json.dumps(body).encode(),{'Content-Type':'application/json'}); codes=[]; done=False
    with urllib.request.urlopen(rq,timeout=900) as resp:
        for line in resp:
            line=line.decode().strip()
            if not line.startswith('data:'): continue
            ch=json.loads(line[5:])
            for t in ch.get('tokens',[]):
                if t==tce: done=True; break
                if b<=t<b+65536: codes.append(t-b)
            if done or ch.get('stop'): break
    tg=time.time()-t0; t1=time.time()
    a=dec().run(None,{'codes':np.array(codes,np.int32)[None,None,:]})[0].reshape(-1).astype(np.float32); td=time.time()-t1
    return a,dict(tokens=len(codes),gen=round(tg,2),dec=round(td,2),audio=round(len(a)/24000,2))
