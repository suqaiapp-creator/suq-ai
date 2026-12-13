# Hugging Face Space (Docker, CPU basic المجاني: 2 vCPU / 16GB). المنفذ 7860 والمستخدم 1000 حسب شروط HF.
FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends git cmake g++ make ca-certificates && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 https://github.com/ggml-org/llama.cpp /src && cd /src && cmake -B build -DLLAMA_CURL=OFF -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF && cmake --build build -j2 --target llama-server

FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/* \
 && pip install --no-cache-dir numpy scipy onnxruntime huggingface_hub \
 && useradd -m -u 1000 user
COPY --from=build /src/build/bin/llama-server /usr/local/bin/llama-server
WORKDIR /home/user/app
COPY --chown=user . .
USER user
RUN python3 fetch-models.py /home/user/models
ENV MODELS=/home/user/models PORT=7860 THREADS=2
EXPOSE 7860
CMD ["./start.sh"]
