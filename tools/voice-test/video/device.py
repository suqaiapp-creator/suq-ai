import asyncio, json, os, subprocess, sys, tempfile, time
from playwright.async_api import async_playwright
voices={v["slug"]:v for v in json.load(open("/home/claude/suq-ai/lib/studio/voice/lab-voices.json"))}
def rss_mb():
    out=subprocess.run("ps -eo rss,args | grep -E 'chrome.*--type=(renderer|utility)' | grep -v grep | awk '{s+=$1} END{print s/1024}'",shell=True,capture_output=True,text=True).stdout.strip(); return float(out or 0)
SYN="""async (o)=>{const H=window.H;const t0=performance.now();const api=await H.createVoiceSession(o.voice,{onProgress:()=>{}});const tInit=performance.now()-t0;
 const t1=performance.now();const r=await api.synth({text:o.text,speed:1,diacritize:o.voice.needs_tashkeel});const tSyn=performance.now()-t1;
 return {init:tInit,syn:tSyn,audio:r.samples.length/r.sampleRate,notCached:!!api.info?.notCached,heap:(performance.memory||{}).usedJSHeapSize/1e6};}"""
TEXT={"ar":"عطر العود الملكي. رائحة فاخرة تدوم طويلاً، بسعر مئتان وتسعة وأربعون درهماً. اطلب الآن من دار الفخامة.","en":"Royal Oud Perfume. Long lasting luxury scent, only two hundred forty-nine dirhams. Order now at Dar Al Fakhama."}
async def main():
    ud=tempfile.mkdtemp(prefix="devprof.")
    async with async_playwright() as p:
        for label,opts in (("desktop",{}),("mobile-emulated (iPhone UA 390x844, 4x CPU throttle)",{"mobile":True})):
            print("\n###",label)
            ctx=await p.chromium.launch_persistent_context(tempfile.mkdtemp(prefix="devp."),executable_path="/usr/bin/google-chrome",args=["--no-sandbox"],
                viewport={"width":390,"height":844} if opts else {"width":1200,"height":800},
                user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" if opts else None)
            pg=await ctx.new_page(); await pg.goto("http://127.0.0.1:8793/index.html"); await pg.wait_for_function("window.H")
            cdp=await ctx.new_cdp_session(pg)
            if opts: await cdp.send("Emulation.setCPUThrottlingRate",{"rate":4})
            for slug in ("ar-emirati-female-piper","ar-msa-nabra","en-us-joe-piper"):
                v=voices[slug]; o={"voice":v,"text":TEXT[v["lang"]]}
                r1=await pg.evaluate(SYN,o); rss1=rss_mb()
                print(f"{slug}: first load init {r1['init']/1000:.1f}s synth {r1['syn']/1000:.1f}s audio {r1['audio']:.1f}s RTF {r1['syn']/1000/r1['audio']:.2f} rss≈{rss1:.0f}MB notCached={r1['notCached']}")
                # إعادة فتح الصفحة (إغلاق التبويب وفتح جديد) ثم تعطيل الشبكة: يجب أن يعمل من الكاش
                await pg.close(); pg=await ctx.new_page(); await pg.goto("http://127.0.0.1:8793/index.html"); await pg.wait_for_function("window.H")
                cdp=await ctx.new_cdp_session(pg)
                if opts: await cdp.send("Emulation.setCPUThrottlingRate",{"rate":4})
                reqs=[]; pg.on("request",lambda rq:reqs.append(rq.url))
                await ctx.set_offline(True)
                try:
                    r2=await pg.evaluate(SYN,o); net=[u for u in reqs if "huggingface" in u or ".hf.co" in u]
                    print(f"   reopen+OFFLINE: ok init {r2['init']/1000:.1f}s synth {r2['syn']/1000:.1f}s RTF {r2['syn']/1000/r2['audio']:.2f} model-network-requests={len(net)}")
                except Exception as e: print("   reopen+OFFLINE: FAIL",str(e)[:150])
                await ctx.set_offline(False)
            await ctx.close()
asyncio.run(main())
