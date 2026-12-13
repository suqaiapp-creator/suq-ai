import sys,json,time,os,numpy as np
sys.path.insert(0,'/tmp/au'); sys.path.insert(0,'/tmp/vo'); import run
from scipy.io import wavfile
os.makedirs('/tmp/v5/au',exist_ok=True)
SC={'msa':json.load(open('/tmp/v5/scripts_msa.json')),'gulf':json.load(open('/tmp/v5/scripts_gulf.json'))}
def w16(f,a): wavfile.write(f,24000,(np.clip(a,-1,1)*32767).astype(np.int16))
def trim(a,db=-40,pad=.05):
    pk=np.abs(a).max(); idx=np.where(np.abs(a)>pk*10**(db/20))[0]; p=int(pad*24000); return a[max(0,idx[0]-p):idx[-1]+p+1]
log=open('/tmp/v5/au/log.jsonl','a')
jobs=[]
for voice in ('female_1','male_1'):
    for pid in SC['msa']:
        jobs.append((voice,'ar_msa',pid,SC['msa'][pid]['ar'])); jobs.append((voice,'ar_gulf',pid,SC['gulf'][pid]['ar'])); jobs.append((voice,'en',pid,SC['msa'][pid]['en']))
for voice,kind,pid,segs in jobs:
    out=f'/tmp/v5/au/AUDAR_{pid}_{kind}_{voice}.wav'
    if os.path.exists(out): continue
    parts=[]
    for seg in segs:
        if seg['id'] not in('intro','price','cta'): continue
        text=seg['alts'][0]
        a,info=run.synth_line(voice,text); a=trim(a); parts+=[a,np.zeros(int(.5*24000),np.float32)]
        log.write(json.dumps(dict(voice=voice,kind=kind,pid=pid,seg=seg['id'],text=text,**info),ensure_ascii=False)+'\n'); log.flush()
    w16(out,np.concatenate(parts))
print('BENCH_DONE',flush=True)
