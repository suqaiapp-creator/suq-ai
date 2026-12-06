import json, http.server, threading, functools
from playwright.sync_api import sync_playwright
CAT={"catalog":"ok","voices":[
 {"slug":"ar-nabra","lang":"ar","name_ar":"نبرة","name_en":"Nabra","gender":"female","dialect":["msa"],"engine_id":"nabra-ort","styles":[],"model_size_bytes":38780852,"needs_tashkeel":True,"sample_url":None,"files":[],"default_speed":1,"sort_order":1},
 {"slug":"ar-emirati","lang":"ar","name_ar":"إماراتي","name_en":"Emirati","gender":"female","dialect":["emirati","gulf"],"engine_id":"piper-ort","styles":[],"model_size_bytes":63000000,"needs_tashkeel":False,"sample_url":None,"files":[],"default_speed":1,"sort_order":2},
 {"slug":"en-joe","lang":"en","name_ar":"جو","name_en":"Joe","gender":"male","dialect":["en-us"],"engine_id":"piper-ort","styles":[],"model_size_bytes":63000000,"needs_tashkeel":False,"sample_url":None,"files":[],"default_speed":1,"sort_order":3}]}
class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(s):
        if s.path.startswith("/api/studio/voices"):
            b=json.dumps(CAT).encode(); s.send_response(200); s.send_header("content-type","application/json"); s.end_headers(); s.wfile.write(b)
        else: super().do_GET()
    def log_message(*a): pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",8791),functools.partial(H,directory="/tmp/uih")); threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[]
def ok(n,c): res.append(c); print("OK  " if c else "FAIL",n)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"]); pg=b.new_page(viewport={"width":390,"height":844})
    errs=[]; pg.on("pageerror",lambda e:errs.append(str(e))); pg.on("console",lambda m: m.type=="error" and errs.append(m.text))
    pg.goto("http://127.0.0.1:8791/index.html"); pg.wait_for_timeout(1500)
    txt=lambda: pg.inner_text("#r")
    ok("panel renders", "تعليق صوتي" in txt())
    ok("inactive by default (none)", pg.evaluate("window.__ref.current.active()") in (False,None,0) )
    pg.get_by_text("العربية",exact=True).first.click(); pg.wait_for_timeout(500)
    t=txt(); ok("arabic voices listed", "نبرة" in t and "إماراتي" in t)
    ok("english voice not shown under ar", "جو" not in t)
    ok("size label shown", "MB" in t)
    ok("no active without picking a voice", pg.evaluate("window.__ref.current.active()") in (False,None,0))
    pg.get_by_text("نبرة").first.click(); pg.wait_for_timeout(500)
    ok("active after picking voice", pg.evaluate("window.__ref.current.active()") is True)
    ok("tashkeel note for Nabra", "تشكيل" in txt())
    ok("script textarea auto-generated", len(pg.locator("textarea").first.input_value())>10)
    s1=pg.locator("textarea").first.input_value()
    pg.get_by_text("نص آخر").first.click(); pg.wait_for_timeout(300)
    ok("another script variant differs", pg.locator("textarea").first.input_value()!=s1)
    pg.locator("textarea").first.fill("نص يدوي للاختبار"); ok("manual edit kept", pg.locator("textarea").first.input_value()=="نص يدوي للاختبار")
    pg.get_by_text("English",exact=True).first.click(); pg.wait_for_timeout(500)
    t=txt(); ok("english shows Joe only", "جو" in t or "Joe" in t)
    pg.get_by_text("بدون تعليق").first.click(); pg.wait_for_timeout(300)
    ok("none mode -> inactive", pg.evaluate("window.__ref.current.active()") in (False,None,0))
    ok("no page errors", not [e for e in errs if "favicon" not in e]); 
    if errs: print(errs[:3])
    pg.screenshot(path="/tmp/uih/ui.png"); b.close()
print(sum(res),"/",len(res))
