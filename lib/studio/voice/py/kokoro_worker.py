"""ZAHLA Voice — Kokoro ONNX worker (تجريبي، غير معتمد للإنتاج). يقرأ ملف مهام JSON ويكتب WAV 24kHz لكل مهمة.
python kokoro_worker.py jobs.json   (jobs: {model_dir, lib_dir, jobs:[{text, voice, speed, pause_ms, out}]})
النص يُقسَّم عند علامات الجمل؛ و«|» = وقفة صريحة إضافية. لا شبكة، لا تنزيل."""
import json, re, sys, time, numpy as np
cfg = json.load(open(sys.argv[1])); sys.path.insert(0, cfg["lib_dir"])
import onnxruntime as ort
from scipy.io import wavfile
from kokoro_onnx.tokenizer import Tokenizer
SR = 24000
sess = ort.InferenceSession(cfg["model_dir"] + "/model_quantized.onnx", providers=["CPUExecutionProvider"])
tok = Tokenizer(); voices = {}
def voice(v):
    if v not in voices: voices[v] = np.fromfile(f'{cfg["model_dir"]}/voices/{v}.bin', dtype=np.float32).reshape(-1, 256)
    return voices[v]
def say(seg, v, speed):
    ph = tok.phonemize(seg, "en-us"); ids = tok.tokenize(ph)[:500]
    style = voice(v)[len(ids)][None, :]
    out = sess.run(None, {"input_ids": np.array([[0] + ids + [0]], dtype=np.int64), "style": style.astype(np.float32), "speed": np.array([speed], dtype=np.float32)})[0][0]
    return out
def trim(a, thr=0.01):
    idx = np.where(np.abs(a) > thr)[0]
    return a[max(0, idx[0] - 600): idx[-1] + 1200] if len(idx) else a
res = []
for j in cfg["jobs"]:
    t0 = time.time(); parts = []
    for blk in [b for b in j["text"].split("|")]:
        segs = [s.strip() for s in re.split(r"(?<=[.!?…])\s+", blk) if s.strip()]
        for k, s in enumerate(segs):
            parts.append(trim(say(s, j["voice"], j.get("speed", 1.0))))
            if k < len(segs) - 1: parts.append(np.zeros(int(SR * j.get("pause_ms", 260) / 1000), np.float32))
        parts.append(np.zeros(int(SR * j.get("bar_ms", 380) / 1000), np.float32))
    a = np.concatenate(parts[:-1]) if parts else np.zeros(1, np.float32)
    wavfile.write(j["out"], SR, (np.clip(a, -1, 1) * 32767).astype(np.int16))
    res.append({"out": j["out"], "sec": round(len(a) / SR, 2), "gen_s": round(time.time() - t0, 2)})
print(json.dumps(res))
