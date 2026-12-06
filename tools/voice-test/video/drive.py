import asyncio, base64, json, sys, os
from playwright.async_api import async_playwright
VV=os.path.dirname(os.path.abspath(__file__))
voices={v["slug"]:v for v in json.load(open("/home/claude/suq-ai/lib/studio/voice/lab-voices.json"))}
COPY={
 "ar":{"title":"سماعات لاسلكية مبتكرة","features":["صوت نقي وواضح","بطارية تدوم طويلاً","تصميم مريح"],"shopName":"عالم الصوت","price":"٣٩٩ درهم","discount":"20%","cta":"اطلب الآن"},
 "en":{"title":"Wireless Open-Ear Earbuds","features":["Crystal clear sound","All-day battery","Comfortable fit"],"shopName":"Sound World","price":"399 AED","discount":"20%","cta":"Order now"}}
JS="""async (o)=>{
 const H=window.H; const voice=o.voice; const copy=o.copy;
 const plan=H.createPlan({product:{name:copy.title,category:"electronics"},copy,format:o.format,language:o.lang,seed:o.seed||3});
 const ac=H.createAudioContext();
 let vr=null, rep=null, t0=performance.now(), prog=[];
 if(o.withVoice){
   const api=await H.createVoiceSession(voice,{onProgress:p=>{ if(p.phase==='download'&&prog.length<2)prog.push(p.phase)}});
   const script=H.buildVoiceScript({copy,group:plan.group||'general',lang:o.lang,dialect:H.scriptDialect(voice),D:o.seconds,seed:o.seed||3});
   const t1=performance.now();
   const r=await H.renderVoiceover({segments:script.segments,synth:({text,speed})=>api.synth({text,speed:speed*(script.rate||1)*voice.default_speed,diacritize:voice.needs_tashkeel}),audioCtx:ac,speed:1});
   rep={ms:performance.now()-t1,report:r.report,script:script.segments.map(s=>s.text)};
   if(o.silent){for(const c of r.clips){c.buffer.getChannelData(0).fill(0);}} vr={clips:r.clips,volume:1}; vr.clipsInfo=r.clips.map(c=>({start:c.start,end:c.end,rate:c.rate}));
 }
 const t2=performance.now();
 const rec=await H.recordSceneVideo({plan,productUrl:'product.png',seconds:o.seconds,fps:30,quality:'auto',audioCtx:ac,music:o.music,sfx:o.music,voice:vr});
 const buf=new Uint8Array(await rec.blob.arrayBuffer()); let b='';for(let i=0;i<buf.length;i+=32768)b+=String.fromCharCode.apply(null,buf.subarray(i,i+32768));
 return {rep,clips:vr?.clipsInfo||[],w:rec.width,h:rec.height,mime:rec.mime,size:buf.length,sec:rec.seconds,wall:(performance.now()-t2)/1000,diag:H.diagText(rec.diag),b64:btoa(b)};}"""
async def main(jobs):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--autoplay-policy=no-user-gesture-required","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--use-gl=angle"])
        pg=await b.new_page(viewport={"width":1200,"height":900}); logs=[]
        pg.on("console",lambda m:logs.append(m.text)); pg.on("pageerror",lambda e:logs.append("ERR "+str(e)))
        await pg.goto("http://127.0.0.1:8793/index.html"); await pg.wait_for_function("window.H")
        for j in jobs:
            o=dict(j); o["voice"]=voices.get(j.get("slug")); o["copy"]=COPY[j["lang"]]
            try:
                r=await pg.evaluate(JS,o)
            except Exception as e:
                print(j["name"],"FAIL",str(e)[:300]); continue
            ext="mp4" if "mp4" in r["mime"] else "webm"; fn=f'{VV}/out/{j["name"]}.{ext}'; os.makedirs(f"{VV}/out",exist_ok=True)
            open(fn,"wb").write(base64.b64decode(r.pop("b64"))); r["file"]=fn
            json.dump(r,open(fn+".json","w"),ensure_ascii=False,indent=1)
            print(j["name"],r["w"],r["h"],r["mime"],r["size"],"wall",round(r["wall"],1),"clips",len(r["clips"]),r["rep"] and round(r["rep"]["ms"]/1000,1))
        print(logs[:6]); await b.close()
if __name__=="__main__": asyncio.run(main(json.loads(sys.argv[1])))
