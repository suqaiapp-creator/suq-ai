import asyncio, json, sys, os, struct
from playwright.async_api import async_playwright
VV=os.path.dirname(os.path.abspath(__file__))
voices={v["slug"]:v for v in json.load(open("/home/claude/suq-ai/lib/studio/voice/lab-voices.json"))}
PRODUCTS={"ar":[
 {"title":"عطر العود الملكي","features":["رائحة فاخرة تدوم طويلاً","عبوة زجاجية أنيقة"],"shopName":"دار الفخامة","price":"٢٤٩ درهم","discount":"20%","cta":"اطلب الآن"},
 {"title":"قهوة عربية مختصة","features":["تحميص طازج","هيل وزعفران"],"shopName":"مقهى الديرة","price":"85 د.إ","discount":"","cta":"اطلب الآن"},
 {"title":"حقيبة جلدية فاخرة","features":["جلد طبيعي","تصميم عملي"],"shopName":"بيت الجلود","price":"399 درهم","discount":"30%","cta":"اطلب الآن"},
 {"title":"زيت العود المركز","features":["رائحة تدوم طويلاً","مناسب للهدايا"],"shopName":"عبق الشرق","price":"120 درهم","discount":"","cta":"احجز الآن"},
 {"title":"سماعات لاسلكية","features":["صوت نقي","عزل للضوضاء"],"shopName":"عالم الصوت","price":"2,100 د.إ","discount":"25%","cta":"تسوق الآن"},
 {"title":"عباية مطرزة","features":["قماش ناعم","تطريز يدوي"],"shopName":"دار الأناقة","price":"550 درهم","discount":"10%","cta":"اطلبي الآن"},
 {"title":"تمر خلاص فاخر","features":["طعم طبيعي","علبة هدايا"],"shopName":"نخيل الإمارات","price":"65 درهم","discount":"","cta":"اطلب الآن"},
 {"title":"ساعة ذكية رياضية","features":["بطارية تدوم أسبوعاً","مقاومة للماء"],"shopName":"متجر التقنية","price":"1,250 درهم","discount":"15%","cta":"تسوق الآن"}]}
VARS=json.loads(sys.argv[1])
JS="""async (o)=>{const H=window.H;const api=await H.createVoiceSession(o.voice,{onProgress:()=>{}});const out=[];
 for(const copy of o.products){const sc=H.buildVoiceScript({copy,group:'general',lang:'ar',dialect:'gulf',D:10,seed:3});
  for(const sg of sc.segments){for(const v of o.vars){const r=await api.synth({text:sg.text,speed:v.speed,diacritize:false,over:v.over||null});
   out.push({text:sg.text,var:v.name,sr:r.sampleRate,pcm:Array.from(r.samples.map(x=>Math.max(-1,Math.min(1,x))*32767|0))});}}}
 return out;}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"]); pg=await b.new_page()
        await pg.goto("http://127.0.0.1:8793/index.html"); await pg.wait_for_function("window.H")
        r=await pg.evaluate(JS,{"voice":voices["ar-emirati-female-piper"],"products":PRODUCTS["ar"],"vars":VARS})
        json.dump(r,open(VV+"/tune_out.json","w"),ensure_ascii=False); print(len(r)); await b.close()
asyncio.run(main())
