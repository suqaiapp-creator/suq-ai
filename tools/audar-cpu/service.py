"""خدمة HTTP صغيرة لـ Audar على جهاز مستقل (CPU، بلا اشتراك). POST /synth {voice,lang,text} -> WAV 24k mono; GET /health.
التشغيل: AUDAR_TOKEN=... NEUCODEC_DECODER=... python3 service.py [port=8100]   (llama-server يعمل على AUDAR_URL، انظر README)
طلب واحد في كل مرة (قفل): المعالج يخدم صوتاً واحداً؛ الطلبات الإضافية تنتظر دورها. لا تعرِّض المنفذ للإنترنت إلا خلف TLS ومع AUDAR_TOKEN."""
import io, json, os, sys, threading, time, hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import numpy as np
from scipy.io import wavfile
import audar
VOICES = {"female_1", "female_2", "female_3", "male_1", "male_2", "male_3"}
TOKEN = os.environ.get("AUDAR_TOKEN", ""); LOCK = threading.Lock(); CACHE = {}

class H(BaseHTTPRequestHandler):
    def _send(self, code, body, ctype="application/json", extra=None):
        self.send_response(code); self.send_header("Content-Type", ctype); self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items(): self.send_header(k, v)
        self.end_headers(); self.wfile.write(body)
    def _auth(self):
        if not TOKEN: return True
        return hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + TOKEN)
    def do_GET(self):
        if self.path == "/health":  # 200 فقط عندما يكون النموذج جاهزاً؛ أثناء الإقلاع/الاستيقاظ 503 {"loading":true}
            try:
                import urllib.request; urllib.request.urlopen(audar.URL + "/health", timeout=2).read()
            except Exception: return self._send(503, b'{"ok":false,"loading":true}')
            return self._send(200, json.dumps({"ok": True, "voices": sorted(VOICES)}).encode())
        self._send(404, b'{"error":"not_found"}')
    def do_POST(self):
        if self.path != "/synth": return self._send(404, b'{"error":"not_found"}')
        if not self._auth(): return self._send(401, b'{"error":"auth"}')
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if n <= 0 or n > 4096: return self._send(400, b'{"error":"bad_request"}')
            d = json.loads(self.rfile.read(n)); v, lang, text = d.get("voice"), "en" if d.get("lang") == "en" else "ar", " ".join(str(d.get("text", "")).split())
            if v not in VOICES or not text or len(text) > 240: return self._send(400, b'{"error":"bad_request"}')
            key = (v, lang, text)
            with LOCK:
                if key not in CACHE:
                    t0 = time.time(); a, _ = audar.synth(v, text, lang); CACHE[key] = (a, int((time.time() - t0) * 1000))
                    if len(CACHE) > 200: CACHE.pop(next(iter(CACHE)))
                a, ms = CACHE[key]
            b = io.BytesIO(); wavfile.write(b, 24000, (np.clip(a, -1, 1) * 32767).astype(np.int16))
            self._send(200, b.getvalue(), "audio/wav", {"x-audar-ms": str(ms)})
        except Exception as e:
            print("synth error:", type(e).__name__, file=sys.stderr); self._send(500, b'{"error":"failed"}')
    def log_message(self, *a): pass

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8100
    print("audar service on", port, "(token required)" if TOKEN else "(NO TOKEN — local only)")
    ThreadingHTTPServer(("0.0.0.0", port), H).serve_forever()
