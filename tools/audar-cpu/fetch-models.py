"""ينزّل النموذجين من مصادرهما العامة (بلا توكن) إلى المجلد المعطى: python3 fetch-models.py /models
 - GGUF: audarai/Audar-TTS-V1-Flash (Audar Open License v1.0)   - مفكك NeuCodec: مرآة غير مقيّدة Apache-2.0 (للاستبدال بالرسمي بعد قبول الشرط)"""
import sys, os, shutil
from huggingface_hub import hf_hub_download, list_repo_files
d = sys.argv[1] if len(sys.argv) > 1 else "/models"; os.makedirs(d, exist_ok=True)
shutil.copy(hf_hub_download("audarai/Audar-TTS-V1-Flash", "Audar-TTS-V1-Flash-Q4_K_M.gguf"), f"{d}/audar.gguf")
shutil.copy(hf_hub_download("audarai/Audar-TTS-V1-Flash", "LICENSE"), f"{d}/AUDAR-LICENSE")  # الترخيص يُشحن مع النموذج
repo = "aoiandroid/neuphonic-neucodec-onnx-decoder-int8-mirror"
files = [f for f in list_repo_files(repo) if f.endswith(".onnx")]
if len(files) != 1: sys.exit(f"expected one .onnx in {repo}, found {files}")
shutil.copy(hf_hub_download(repo, files[0]), f"{d}/dec8.onnx"); print("ok", os.listdir(d))
