#!/bin/sh
# يشغّل llama-server (محلياً فقط) ثم خدمة HTTP على PORT مع AUDAR_TOKEN الإلزامي.
set -e
[ -n "$AUDAR_TOKEN" ] || { echo "AUDAR_TOKEN is required"; exit 1; }
M=${MODELS:-/models}; export NEUCODEC_DECODER=$M/dec8.onnx
llama-server -m $M/audar.gguf --host 127.0.0.1 --port 8099 -c 4096 -t "${THREADS:-2}" --no-webui >/tmp/llama.log 2>&1 &
# الخدمة تبدأ فوراً (HF يحتاج المنفذ مفتوحاً)؛ /health يرجع 503 حتى يجهز النموذج
exec python3 service.py "${PORT:-8100}"
