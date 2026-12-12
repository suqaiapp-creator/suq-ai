import asyncio, json, os
from playwright.async_api import async_playwright
VV=os.path.dirname(os.path.abspath(__file__))
voices={v["slug"]:v for v in json.load(open("/home/claude/suq-ai/lib/studio/voice/lab-voices.json"))}
CTAS=["اطلب الآن","تسوق الآن","احجز الآن","اطلبي الآن","اطلب الحين"]
SHOPS=["دار الفخامة","مقهى الديرة","بيت الجلود"]
VAR={"A_plain":lambda c,s:f"{c}.","B_limited":lambda c,s:f"{c}، قبل نفاد الكمية.","C_shop":lambda c,s:f"{c} من {s}.","D_shop_limited":lambda c,s:f"{c} من {s} قبل نفاد الكمية.","E_comma_pad":lambda c,s:f"، {c} .","F_dup":lambda c,s:f"{c}، {c}."}
items=[{"text":f(c,s),"var":k} for k,f in VAR.items() for c in CTAS for s in SHOPS[:2]]
JS="""async (o)=>{const H=window.H;const api=await H.createVoiceSession(o.voice,{onProgress:()=>{}});const out=[];
 for(const it of o.items){const r=await api.synth({text:it.text,speed:1,diacritize:false});out.push({text:it.text,var:it.var,sr:r.sampleRate,pcm:Array.from(r.samples.map(x=>Math.max(-1,Math.min(1,x))*32767|0))});}return out;}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"]); pg=await b.new_page()
        await pg.goto("http://127.0.0.1:8793/index.html"); await pg.wait_for_function("window.H")
        r=await pg.evaluate(JS,{"voice":voices["ar-emirati-female-piper"],"items":items})
        json.dump(r,open(VV+"/cta_out.json","w"),ensure_ascii=False); print(len(r)); await b.close()
asyncio.run(main())
