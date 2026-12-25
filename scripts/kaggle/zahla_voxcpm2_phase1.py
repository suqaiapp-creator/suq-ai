# ZAHLA — VoxCPM2 Phase 1 (Emirati + Gulf voices only, 12 clips). ONE CELL. Experimental, not approved for production.
# Kaggle: Session options → Accelerator = GPU T4 x2 (only the FIRST GPU is used), Internet = On → run this cell.
# Voices are designed from a text description. Nobody is cloned. No personal recordings. No Whisper. No English (Kokoro covers it).
# Official sources checked: huggingface.co/openbmb/VoxCPM2 (Apache-2.0, 30 languages incl. Arabic, voice design by "(description)text"), PyPI voxcpm 2.0.3.
# The model card does NOT promise Emirati/Gulf dialects: judge the accent by ear. Pronouncing Arabic is not the same as an Emirati accent.
import os, sys, json, time, shutil, subprocess, wave, base64, csv, random
import numpy as np

# ---------------- settings ----------------
DTYPE = "auto"        # auto: bfloat16 if GPU compute capability >= 8, else float32 (T4 = 7.5 → float32). Manual alternatives: "float16" (half the memory, untested for quality)
CFG, STEPS = 2.0, 10  # model-card defaults
SEED_BASE = 1000
CANDIDATES = 3
MIN_FREE_GIB = 12.5   # float32 needs about 9.2 GiB weights + ~0.4 VAE + KV cache/activations; checked on GPU 0 ONLY (never assume two GPUs add up)
MAX_MINUTES = 40
OUT = "/kaggle/working/zahla_voxcpm_phase1" if os.path.isdir("/kaggle/working") else "/tmp/zahla_voxcpm_phase1"
DRY = os.environ.get("ZAHLA_DRY") == "1"   # developer check without GPU
os.makedirs(OUT, exist_ok=True)

def stop(msg):
    print("\n⛔ STOPPED (no automatic retry):", msg); raise SystemExit(msg)

# ---------------- voices & text ----------------
STYLE = "professional premium commercial voice-over, confident, warm, natural pace"
VOICES = {
 "ae_male":     "A confident Emirati Arabic man in his thirties, speaking Gulf Arabic with a clear Emirati (UAE) accent, warm deep voice, " + STYLE,
 "ae_female":   "A graceful Emirati Arabic woman in her thirties, speaking Gulf Arabic with a clear Emirati (UAE) accent, warm smooth voice, " + STYLE,
 "gulf_male":   "A confident Khaleeji Arabic man in his thirties, speaking Arabic with a general Gulf accent (Saudi / Kuwaiti / Qatari neutral), clear deep voice, " + STYLE,
 "gulf_female": "A graceful Khaleeji Arabic woman in her thirties, speaking Arabic with a general Gulf accent (Saudi / Kuwaiti / Qatari neutral), clear smooth voice, " + STYLE,
}
# test sentences (perfume ad, ~6–9 s). Natural Emirati / Gulf wording. Not product claims.
TEXT = {
 "ae":   "هلا والله! شانيل رقم خمسة. وايد حلو، شوف التفاصيل بنفسك. يالله، اطلبه الحين!",
 "gulf": "يا هلا والله! تعرّف على شانيل رقم خمسة. شوفه بنفسك، واطلبه الحين!",
}

# ---------------- environment ----------------
ENV = {}
if not DRY:
    try:
        import torch
    except Exception as e: stop(f"torch import failed: {e}")
    if not torch.cuda.is_available(): stop("No GPU. Set Accelerator to GPU T4 x2, then run again.")
    p = torch.cuda.get_device_properties(0)
    free, total = torch.cuda.mem_get_info(0); free_g, tot_g = free / 2**30, total / 2**30
    ENV = dict(torch=torch.__version__, cuda=torch.version.cuda, gpu=p.name, cc=f"{p.major}.{p.minor}", gpu0_total_gib=round(tot_g, 1), gpu0_free_gib=round(free_g, 1), gpus=torch.cuda.device_count())
    print(ENV)
    want = DTYPE if DTYPE != "auto" else ("bfloat16" if p.major >= 8 else "float32")
    need = MIN_FREE_GIB if want == "float32" else 7.0
    if free_g < need: stop(f"GPU 0 has only {free_g:.1f} GiB free; {want} needs ≥ {need} GiB on ONE GPU (two GPUs are not combined). Try DTYPE='float16' manually or a different accelerator.")
    try:
        from packaging.version import Version
        if Version(torch.__version__.split("+")[0]) < Version("2.5.0"): stop(f"torch {torch.__version__} < 2.5 required by VoxCPM2. Not upgrading automatically (large download).")
    except ImportError: pass

    def pip(*a):
        r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", *a], capture_output=True, text=True)
        if r.returncode: print("pip error:", (r.stderr or r.stdout)[-800:])
        return r.returncode
    pip("--no-deps", "voxcpm==2.0.3")                      # minimal install: avoids pulling gradio/funasr/etc. that clash with Kaggle
    pip("einops", "inflect", "wetext", "regex", "safetensors", "soundfile", "librosa", "pydantic", "tqdm", "transformers>=4.36.2", "huggingface_hub")
    for _ in range(5):                                      # small missing-dependency fix only (not the model)
        try:
            from voxcpm import VoxCPM; break
        except ModuleNotFoundError as e:
            print("installing missing dependency:", e.name); pip(e.name.split(".")[0])
        except Exception as e: stop(f"voxcpm import failed: {type(e).__name__}: {e}")
    else: stop("voxcpm could not be imported")

    # ---------------- load model (ONE attempt) ----------------
    try:
        from huggingface_hub import snapshot_download
        t = time.time(); MODEL_DIR = snapshot_download("openbmb/VoxCPM2", local_dir="/tmp/VoxCPM2")
        cfgp = os.path.join(MODEL_DIR, "config.json"); cfg = json.load(open(cfgp)); cfg["dtype"] = want; json.dump(cfg, open(cfgp, "w"), indent=1)
        MODEL = VoxCPM.from_pretrained(MODEL_DIR, load_denoiser=False, optimize=False, device="cuda:0")
    except torch.cuda.OutOfMemoryError as e: stop(f"GPU out of memory while loading the model ({want}): {str(e)[:150]}")
    except Exception as e: stop(f"model load failed: {type(e).__name__}: {str(e)[:300]}")
    SR = MODEL.tts_model.sample_rate; ENV.update(dtype=str(getattr(MODEL.tts_model.config, "dtype", want)), sample_rate=SR, load_s=round(time.time() - t, 1),
                                                   vram_after_load_gib=round(torch.cuda.memory_allocated(0) / 2**30, 2))
    print("model loaded:", ENV)
else:
    SR = 48000

# ---------------- generation: save + show after EVERY clip ----------------
def seed_all(s):
    random.seed(s); np.random.seed(s)
    if not DRY: torch.manual_seed(s); torch.cuda.manual_seed_all(s)
def show_player(path, label):
    try:
        from IPython.display import HTML, display
        b = base64.b64encode(open(path, "rb").read()).decode(); mt = "audio/mpeg" if path.endswith("mp3") else "audio/wav"
        display(HTML(f"<div style='margin:6px 0'><b>{label}</b><br><audio controls src='data:{mt};base64,{b}'></audio></div>"))
    except Exception: pass
def save_clip(x, base):
    pk = float(np.max(np.abs(x)) + 1e-9); y = x * (0.89 / pk) if pk > 0.89 else x
    wavp = base + ".wav"
    with wave.open(wavp, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
    if shutil.which("ffmpeg"):
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wavp, "-b:a", "160k", base + ".mp3"]); os.remove(wavp); return base + ".mp3"
    return wavp

T0 = time.time(); rows = []; CSV = os.path.join(OUT, "results.csv")
def write_csv():
    with open(CSV, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["file", "voice", "candidate", "seed", "text", "sec", "gen_s", "rtf", "vram_peak_gib"]); w.writeheader(); [w.writerow(r) for r in rows]

try:
    for vk, desc in VOICES.items():
        txt = TEXT["ae" if vk.startswith("ae") else "gulf"]
        for i in range(1, CANDIDATES + 1):
            if (time.time() - T0) / 60 > MAX_MINUTES: stop("time guard reached (MAX_MINUTES); clips so far are saved")
            seed = SEED_BASE + i; seed_all(seed); t = time.time()
            try:
                if DRY:
                    n = int(SR * 6); x = (0.2 * np.sin(2 * np.pi * (150 + 40 * i) * np.arange(n) / SR)).astype(np.float32)
                else:
                    x = np.asarray(MODEL.generate(text=f"({desc}){txt}", cfg_value=CFG, inference_timesteps=STEPS, normalize=False, denoise=False, retry_badcase=True), dtype=np.float32)
                    torch.cuda.synchronize()
            except Exception as e:
                if (not DRY) and isinstance(e, torch.cuda.OutOfMemoryError): stop(f"GPU out of memory while generating {vk} cand{i}; earlier clips are saved")
                stop(f"generation failed on {vk} cand{i}: {type(e).__name__}: {str(e)[:250]}")
            gs = time.time() - t; dur = len(x) / SR
            p = save_clip(x, os.path.join(OUT, f"{vk}_cand{i}"))
            rows.append(dict(file=os.path.basename(p), voice=vk, candidate=i, seed=seed, text=txt, sec=round(dur, 2), gen_s=round(gs, 1), rtf=round(gs / max(dur, .01), 2),
                             vram_peak_gib=None if DRY else round(torch.cuda.max_memory_allocated(0) / 2**30, 2)))
            write_csv()                                             # saved immediately after each clip
            print(f"✔ {vk} cand{i}: {dur:.1f}s audio, {gs:.1f}s to generate")
            show_player(p, f"{vk} — candidate {i}")
finally:
    write_csv()
    json.dump(dict(env=ENV, clips=len(rows), minutes=round((time.time() - T0) / 60, 1), dtype=want if not DRY else "dry"), open(os.path.join(OUT, "summary.json"), "w"), indent=1)
    open(os.path.join(OUT, "README.txt"), "w").write("ZAHLA VoxCPM2 phase 1: EXPERIMENTAL, not approved for production. Voices designed from text, no cloning, no personal recordings. AI-generated audio must be labelled as such (model card). Apache-2.0 per model card; training-data provenance not stated. Dialect support not documented by authors: judge by ear.\n")
    z = shutil.make_archive(OUT, "zip", OUT); print("\nZIP:", z, round(os.path.getsize(z) / 2**20, 1), "MB")
print("\nDONE. Listen above. Tell me per voice: is the accent really Emirati/Gulf? which candidate is best? any robotic/garbled parts?")
