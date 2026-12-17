# The models the server would otherwise download on first use: whisper.cpp's tiny, base and small
# models (transcripts) and Kokoro v1.0 (voiceover). Downloading them at run time broke voiceover
# whenever a data root was new or upstream re-packed a file (sherpa-onnx did on 2026-10-26), so
# they are fetched once, here, checksummed, and published as
#   ghcr.io/mvp2o-ai/cuttingfloor:models-v<N>
# which the main Dockerfile's runtime stage copies from, pinned by digest. To change a model: edit
# this file and the pins in packages/engine (transcribe.ts, voice.ts), bump N, and run
# tools/models/publish.sh (it prints the new digest to put in the Dockerfile). The files don't
# depend on the CPU, so the fetch runs once on the build machine and the image is published for
# both amd64 and arm64.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS fetch
ARG WHISPER_REVISION=5359861c739e955e79d9a303bcbc70fb988958b1
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates bzip2 \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /models \
 && fetch() { curl -fsSL --retry 5 -o "/models/ggml-$1.bin" "https://huggingface.co/ggerganov/whisper.cpp/resolve/$WHISPER_REVISION/ggml-$1.bin" \
      && echo "$2  /models/ggml-$1.bin" | sha256sum -c -; } \
 && fetch tiny be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21 \
 && fetch base 60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe \
 && fetch small 1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b \
 && curl -fsSL --retry 5 -o /tmp/kokoro.tar.bz2 https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2 \
 && echo "60703707bc05ccd48d60e1eb723f38b07d6e474795a0b6a588d7220400e0f7a4  /tmp/kokoro.tar.bz2" | sha256sum -c - \
 && tar -xjf /tmp/kokoro.tar.bz2 -C /models --no-same-owner && rm /tmp/kokoro.tar.bz2

FROM scratch
COPY --from=fetch /models /models
LABEL org.opencontainers.image.source=https://github.com/mvp2o-ai/cuttingfloor \
      org.opencontainers.image.description="cuttingfloor runtime models (whisper.cpp tiny, base, small; Kokoro v1.0)"
