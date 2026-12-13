# Audar CPU service — بلا GPU ولا اشتراك. غير مختبر كحاوية هنا (اختُبرت المكونات مباشرة على الجهاز).
FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends git cmake g++ make ca-certificates && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 https://github.com/ggml-org/llama.cpp /src && cd /src && cmake -B build -DLLAMA_CURL=OFF -DBUILD_SHARED_LIBS=OFF && cmake --build build -j2 --target llama-server
FROM python:3.11-slim
RUN pip install --no-cache-dir numpy scipy onnxruntime huggingface_hub
COPY --from=build /src/build/bin/llama-server /usr/local/bin/llama-server
WORKDIR /app
COPY . /app
RUN python3 fetch-models.py /models
ENV PORT=8100 THREADS=2
EXPOSE 8100
CMD ["./start.sh"]
