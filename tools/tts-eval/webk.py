import json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--enable-precise-memory-info'])
    pg=b.new_page(); pg.on('console',lambda m:print('console',m.text[:200]))
    pg.goto('http://localhost:8777/k.html'); r=pg.evaluate('run()'); print("RESULT_K",json.dumps(r)); b.close()
