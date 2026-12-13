#!/usr/bin/env python3
"""Audar-TTS-V1-Flash on CPU with precomputed voiceprints (no encoder, no torch).
Needs: llama-server running Audar GGUF (see README), onnxruntime, numpy, scipy.
Usage: python3 audar.py --voice female_1 --text "..." --out line.wav [--lang ar|en]
"""
import argparse, json, os, re, time, urllib.request
import numpy as np
from scipy.io import wavfile
HERE = os.path.dirname(os.path.abspath(__file__))
URL = os.environ.get("AUDAR_URL", "http://127.0.0.1:8099")
DECODER = os.environ.get("NEUCODEC_DECODER", "/tmp/au/dec8.onnx")
LEX = os.environ.get("AUDAR_LEXICON") or next((p for p in (os.path.join(HERE, "lexicon.json"), os.path.join(HERE, "..", "voice-lexicon", "lexicon.json")) if os.path.exists(p)), os.path.join(HERE, "lexicon.json"))
_c = {}

def _post(path, d):
    r = urllib.request.Request(URL + path, json.dumps(d).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(r, timeout=900))

def tok(s): return _post("/tokenize", {"content": s, "parse_special": True, "add_special": False})["tokens"]

def voiceprint(v):
    if v not in _c:
        j = json.load(open(os.path.join(HERE, "voiceprints", v + ".json")))
        _c[v] = (j["ref_text"], "".join(f"<|speech_{x}|>" for x in j["codes"]))
    return _c[v]

def pronounce(text, lang):
    """Editable pronunciation lexicon (tools/voice-lexicon/lexicon.json, section audar_<lang>): on-screen text -> spoken text."""
    try: lx = json.load(open(LEX)).get("audar_" + lang, {})
    except Exception: lx = {}
    for k in sorted((k for k in lx if not k.startswith("_")), key=len, reverse=True): text = text.replace(k, lx[k])
    return text

def decoder():
    if "d" not in _c:
        import onnxruntime as ort
        _c["d"] = ort.InferenceSession(DECODER, providers=["CPUExecutionProvider"])
    return _c["d"]

def synth(voice, text, lang="ar", temp=0.7, seed=7, max_tokens=900):
    ref_text, ref = voiceprint(voice); text = pronounce(text, lang)
    if "b" not in _c: _c["b"] = tok("<|speech_0|>")[0]; _c["e"] = tok("<|TARGET_CODES_END|>")[0]
    b, tce = _c["b"], _c["e"]
    prompt = f"user: Convert the text to speech:<|REF_TEXT_START|>{ref_text}<|REF_TEXT_END|><|REF_SPEECH_START|>{ref}<|REF_SPEECH_END|><|TARGET_TEXT_START|>{text}<|TARGET_TEXT_END|>\nassistant:<|TARGET_CODES_START|>"
    body = {"prompt": tok(prompt), "n_predict": max_tokens, "temperature": temp, "top_k": 40, "top_p": 0.9, "repeat_penalty": 1.1,
            "seed": seed, "return_tokens": True, "cache_prompt": True, "stream": True}
    rq = urllib.request.Request(URL + "/completion", json.dumps(body).encode(), {"Content-Type": "application/json"})
    t0 = time.time(); codes = []; done = False
    with urllib.request.urlopen(rq, timeout=900) as resp:
        for line in resp:
            line = line.decode().strip()
            if not line.startswith("data:"): continue
            ch = json.loads(line[5:])
            for t in ch.get("tokens", []):
                if t == tce: done = True; break
                if b <= t < b + 65536: codes.append(t - b)
            if done or ch.get("stop"): break
    tg = time.time() - t0; t1 = time.time()
    a = decoder().run(None, {"codes": np.array(codes, np.int32)[None, None, :]})[0].reshape(-1).astype(np.float32)
    return a, dict(tokens=len(codes), gen_s=round(tg, 2), dec_s=round(time.time() - t1, 2), audio_s=round(len(a) / 24000, 2))

def save(path, a): wavfile.write(path, 24000, (np.clip(a, -1, 1) * 32767).astype(np.int16))

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--voice", default="female_1"); ap.add_argument("--text", required=True)
    ap.add_argument("--out", required=True); ap.add_argument("--lang", default="ar"); x = ap.parse_args()
    a, info = synth(x.voice, x.text, x.lang); save(x.out, a); print(info)
