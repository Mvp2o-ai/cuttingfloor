# syntax=docker/dockerfile:1
# One image for every role: hosted nodes, render workers and local mode. Everything the
# server needs (Node, FFmpeg, MLT's melt) is in here, so the only thing a user installs is
# Docker. Builds for linux/amd64 and linux/arm64.
#
# Engines come from Debian trixie (FFmpeg 7.1, MLT 7.30) on a base image pinned by digest;
# Dependabot moves the digest. video://server/health reports the exact engine versions.

# whisper.cpp for local transcripts, built from a pinned commit (v1.9.5) for any CPU of the
# target architecture. Its models download on first use, checked against pinned SHA-256s.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS whisper
ARG WHISPER_COMMIT=d2a764c648779feb36d44363f212a29b00aad1af
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential cmake git ca-certificates \
 && git clone --filter=blob:none https://github.com/ggml-org/whisper.cpp /src \
 && git -C /src checkout "$WHISPER_COMMIT" \
 && cmake -S /src -B /src/build -DCMAKE_BUILD_TYPE=Release -DGGML_NATIVE=OFF -DBUILD_SHARED_LIBS=OFF \
      -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF -DGGML_OPENMP=OFF \
 && cmake --build /src/build -j"$(nproc)" --target whisper-cli \
 && strip /src/build/bin/whisper-cli && /src/build/bin/whisper-cli --help >/dev/null

# cf-vision (tools/vision): face detection and region tracking for media.analyze, built
# against the OpenCV the MLT packages already bring, plus the YuNet face model (MIT), pinned.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS vision
ARG YUNET_URL=https://media.githubusercontent.com/media/opencv/opencv_zoo/47534e27c9851bb1128ccc0102f1145e27f23f98/models/face_detection_yunet/face_detection_yunet_2023mar.onnx
ARG YUNET_SHA256=8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4
# MODNet (Apache-2.0) for create.cutout, pinned, then fixed to three working sizes for OpenCV DNN.
ARG MODNET_URL=https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx
ARG MODNET_SHA256=07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9
RUN apt-get update \
 && apt-get install -y --no-install-recommends g++ pkg-config libopencv-dev libopencv-contrib-dev curl ca-certificates \
      python3-onnx
COPY tools/vision/modnet-static.py /src/modnet-static.py
RUN curl -fsSL -o /modnet.onnx "$MODNET_URL" \
 && echo "$MODNET_SHA256  /modnet.onnx" | sha256sum -c - \
 && mkdir /models && python3 /src/modnet-static.py /modnet.onnx /models
COPY tools/vision/vision.cpp /src/vision.cpp
RUN g++ -O2 -std=c++17 /src/vision.cpp -o /cf-vision $(pkg-config --cflags --libs opencv4) \
 && strip /cf-vision \
 && curl -fsSL -o /yunet.onnx "$YUNET_URL" \
 && echo "$YUNET_SHA256  /yunet.onnx" | sha256sum -c -
# cf-segment (tools/vision/segment.cpp): BiRefNet lite (MIT) for create.cutout of any subject,
# on ONNX Runtime's prebuilt CPU release for the target architecture. All pinned and checked.
ARG TARGETARCH
ARG ORT_VERSION=1.30.0
ARG ORT_AMD64_SHA256=a5ed5a3cac51fbb2e90da632ae43d19212faaa20e76484e62bcb7c23ddb3b3fd
ARG ORT_ARM64_SHA256=e16a27a8ed330bbc698df7330b0cf56e722f354e3bcc92118682c74ef3c3e3da
ARG BIREFNET_URL=https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model.onnx
ARG BIREFNET_SHA256=5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333
RUN case "$TARGETARCH" in \
      amd64) asset=x64; sum=$ORT_AMD64_SHA256 ;; \
      arm64) asset=aarch64; sum=$ORT_ARM64_SHA256 ;; \
      *) echo "unsupported $TARGETARCH" && exit 1 ;; \
    esac \
 && curl -fsSL -o /ort.tgz "https://github.com/microsoft/onnxruntime/releases/download/v$ORT_VERSION/onnxruntime-linux-$asset-$ORT_VERSION.tgz" \
 && echo "$sum  /ort.tgz" | sha256sum -c - \
 && mkdir -p /opt/onnxruntime && tar -xzf /ort.tgz -C /opt/onnxruntime --strip-components=1 \
 && curl -fsSL -o /models/birefnet-lite.onnx "$BIREFNET_URL" \
 && echo "$BIREFNET_SHA256  /models/birefnet-lite.onnx" | sha256sum -c -
COPY tools/vision/segment.cpp /src/segment.cpp
RUN g++ -O2 -std=c++17 /src/segment.cpp -o /cf-segment -I/opt/onnxruntime/include \
      $(pkg-config --cflags --libs opencv4) -L/opt/onnxruntime/lib -lonnxruntime \
      -Wl,-rpath,/opt/onnxruntime/lib \
 && strip /cf-segment

# cf-music (tools/music): the music engine that renders scores, on Tracktion Engine (GPL-3.0)
# and JUCE (AGPL-3.0), with Signalsmith Stretch and Signalsmith Linear (MIT) to stretch audio with
# its pitch kept. Each is fetched at a pinned commit and checked against it; one patch
# (tools/music/tracktion-offline-render.patch) takes the real-time sleeps out of offline renders.
# JUCE's GUI modules compile in (Tracktion needs them) but no window or display is ever used.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS music-engine
ARG TE_COMMIT=691df2a80294ac331a3e09c0a4b6db1d53ef8d72
ARG JUCE_COMMIT=7ff644f65d7daa1428c34b9738ebb5c449dc9172
ARG STRETCH_COMMIT=88061fd4eda56a2353c5d65c74aa3f4ccf76f9da
ARG LINEAR_COMMIT=7bb1c8f36794d6980080ce817c91f8da8fe56a66
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential cmake ninja-build git ca-certificates \
      pkg-config libx11-dev libfreetype-dev libfontconfig-dev \
 && rm -rf /var/lib/apt/lists/*
RUN fetch() { \
      git init -q "$1" && git -C "$1" remote add origin "$2" \
      && git -C "$1" fetch -q --depth 1 origin "$3" && git -C "$1" checkout -q FETCH_HEAD \
      && test "$(git -C "$1" rev-parse HEAD)" = "$3"; \
    } \
 && git config --global url."https://github.com/".insteadOf "git@github.com:" \
 && fetch /src/tracktion_engine https://github.com/Tracktion/tracktion_engine.git "$TE_COMMIT" \
 && git -C /src/tracktion_engine submodule update -q --init --depth 1 modules/juce \
 && test "$(git -C /src/tracktion_engine/modules/juce rev-parse HEAD)" = "$JUCE_COMMIT" \
 && fetch /src/stretch https://github.com/Signalsmith-Audio/signalsmith-stretch.git "$STRETCH_COMMIT" \
 && fetch /src/linear https://github.com/Signalsmith-Audio/linear.git "$LINEAR_COMMIT"
COPY tools/music/tracktion-offline-render.patch /src/
RUN git -C /src/tracktion_engine apply /src/tracktion-offline-render.patch
COPY tools/music/CMakeLists.txt /src/cf-music/CMakeLists.txt
COPY tools/music/src /src/cf-music/src
RUN cmake -S /src/cf-music -B /build -G Ninja -DCMAKE_BUILD_TYPE=Release -DTE_ROOT=/src/tracktion_engine \
      -DSTRETCH_ROOT=/src/stretch -DLINEAR_ROOT=/src/linear -DCF_TE_COMMIT="$TE_COMMIT" \
      -DCF_JUCE_COMMIT="$JUCE_COMMIT" -DCF_STRETCH_COMMIT="$STRETCH_COMMIT" \
 && cmake --build /build --target cf-music \
 && cp "$(find /build -name cf-music -type f -perm -u+x | head -1)" /cf-music \
 && strip /cf-music && /cf-music version \
 && mkdir /licences \
 && cp /src/tracktion_engine/LICENSE.md /licences/tracktion_engine-LICENSE.md \
 && cp /src/tracktion_engine/modules/juce/LICENSE.md /licences/juce-LICENSE.md \
 && cp /src/stretch/LICENSE.txt /licences/signalsmith-stretch-LICENSE.txt \
 && cp /src/linear/LICENSE.txt /licences/signalsmith-linear-LICENSE.txt

# The music engine's named instruments and drum kits (packages/schema/src/device-content.json),
# rendered into multisample sets by tools/music/content/build_content.py: FluidSynth plays the
# MuseScore General SoundFont (MIT; its piano Public Domain, strings and drumline CC0; Debian's
# lossless package, pinned by version and the file's SHA-256), kit_909, kit_808_analogue and
# bass_808 are synthesised by the script, kit_lofi is the SoundFont's standard kit through its
# lo-fi chain. The recorded instruments and kits (an `sfz` source) are read from SFZ libraries in
# /src/sfz, each pinned here by a release's SHA-256 or a git commit, under CC0, CC BY 3.0 or CC BY
# 4.0 (credits in device-content.json's sfz_libraries; licence texts copied to /music/licences).
# A name with `same_as` (grand_piano, electric_bass, acoustic_bass, kit_acoustic) is a link to
# the recorded instrument's folder. FLAC files are the same on every architecture, so this runs
# on the build machine's own. The libraries added since (fetched with the build, then deleted, so
# no layer keeps them) follow the same pins.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS music-content
ARG MUSESCORE_SF_VERSION=0.2.1-1
RUN apt-get update \
 && apt-get install -y --no-install-recommends fluidsynth \
      "musescore-general-soundfont-lossless=$MUSESCORE_SF_VERSION" python3 python3-numpy python3-scipy flac \
      ca-certificates curl git unzip \
 && rm -rf /var/lib/apt/lists/*
ARG SALAMANDER_COMMIT=3382bf9496bba2486f5ab0de55a264d1dfc38404
ARG JRHODES3D_COMMIT=4508215a0ec6613a2af19d6f4dc7b329e0e7bba0
ARG EPIANOS_COMMIT=8c3e581acda3594b553948ff0222d4f84a698376
ARG BLACK_AND_GREEN_SHA256=ba95221d32fb6386c5d0a0799b93904fd55520aca017c5f121da290075c140c0
ARG SHINYGUITAR_SHA256=23cf4030cbf9ce9e2c84d7cbb1c022fbca124bfff0ad118a14eda7cf6c921d7b
ARG VIRTUOSITY_SHA256=c6c5d0fe11a394e94be3146a950c3377ec102cb57d189d5a23cec26183d1963a
RUN fetch() { \
      git init -q "$1" && git -C "$1" remote add origin "$2" \
      && for i in 1 2 3; do git -C "$1" fetch -q --depth 1 origin "$3" && break; sleep 10; done \
      && git -C "$1" checkout -q FETCH_HEAD && test "$(git -C "$1" rev-parse HEAD)" = "$3" \
      && rm -rf "$1/.git"; \
    } \
 && release() { \
      curl -fsSL --retry 5 -o /tmp/lib.zip "$2" \
      && echo "$3  /tmp/lib.zip" | sha256sum -c - \
      && mkdir -p "$1" && unzip -q /tmp/lib.zip -d "$1" && rm /tmp/lib.zip; \
    } \
 && mkdir -p /src/sfz && cd /src/sfz \
 && fetch salamander-grand-piano https://github.com/sfzinstruments/SalamanderGrandPiano.git "$SALAMANDER_COMMIT" \
 && fetch jrhodes3d https://github.com/sfzinstruments/jlearman.jRhodes3d.git "$JRHODES3D_COMMIT" \
 && fetch e-pianos https://github.com/sfzinstruments/GregSullivan.E-Pianos.git "$EPIANOS_COMMIT" \
 && release black-and-green-guitars https://github.com/sfzinstruments/karoryfer.black-and-green-guitars/releases/download/v1.000/Karoryfer_Black_And_Green_Guitars_1000.zip "$BLACK_AND_GREEN_SHA256" \
 && release shinyguitar-release https://github.com/sfzinstruments/karoryfer.shinyguitar/releases/download/v1.002/Karoryfer.Shinyguitar.v1.002.zip "$SHINYGUITAR_SHA256" \
 && mv shinyguitar-release/Shinyguitar shinyguitar && rmdir shinyguitar-release \
 && release virtuosity-drums https://github.com/sfzinstruments/virtuosity_drums/releases/download/v0.925/Virtuosity_Drums_v0.925.zip "$VIRTUOSITY_SHA256" \
 && du -sh /src/sfz/*
ARG BLACK_AND_BLUE_SHA256=cf77fc782abf996826fe75cfd948d356968de7c8b967c471c6a433835d2b4f55
ARG MEATBASS_SHA256=bc053061d4f39fb76ba56bc1f323efa228d1f63757c331738812479bcf04fe96
ARG GOGODZE_SHA256=3ff7728f82001af2144e42d94c29770cded57389018e27d4a281f1a0496f7d49
ARG NAKED_DRUMS_COMMIT=407732a548606ac715ad8f3fbac63d9f4df77c0d
# VSCO 2 Community Edition's SFZ branch: only the sustained strings, brass and winds it plays.
ARG VSCO_COMMIT=6dd651d55dde97fd4028699be9d4481f26917891
COPY packages/schema/src/device-content.json /src/music-content.json
COPY tools/music/content/build_content.py /src/build_content.py
RUN fetch() { \
      git init -q "$1" && git -C "$1" remote add origin "$2" \
      && if [ -n "$4" ]; then set -f && git -C "$1" sparse-checkout set --no-cone $4 && set +f; fi \
      && for i in 1 2 3; do git -C "$1" fetch -q --depth 1 ${4:+--filter=blob:none} origin "$3" && break; sleep 10; done \
      && git -C "$1" checkout -q FETCH_HEAD && test "$(git -C "$1" rev-parse HEAD)" = "$3" \
      && rm -rf "$1/.git"; \
    } \
 && release() { \
      curl -fsSL --retry 5 -o /tmp/lib.zip "$2" \
      && echo "$3  /tmp/lib.zip" | sha256sum -c - \
      && mkdir -p "$1" && unzip -q /tmp/lib.zip -d "$1" && rm /tmp/lib.zip; \
    } \
 && cd /src/sfz \
 && release black-and-blue-basses https://github.com/sfzinstruments/karoryfer.black-and-blue-basses/releases/download/v1.002/Black_And_Blue_Basses_1002.zip "$BLACK_AND_BLUE_SHA256" \
 && release meatbass-release https://github.com/sfzinstruments/karoryfer.meatbass/releases/download/v1.001/Karoryfer.Meatbass.v1.001.zip "$MEATBASS_SHA256" \
 && mv meatbass-release/Meatbass meatbass && rmdir meatbass-release \
 && release gogodze-release https://github.com/sfzinstruments/karoryfer.gogodze-phu-vol-ii/releases/download/v1.001/Karoryfer_Gogodze_Phu_vol_II.v1.001.zip "$GOGODZE_SHA256" \
 && mv gogodze-release/Gogodze_Phu_vol_II gogodze-phu-vol-ii && rmdir gogodze-release \
 && fetch naked-drums https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums.git "$NAKED_DRUMS_COMMIT" \
 && fetch vsco-2-ce https://github.com/sgossner/VSCO-2-CE.git "$VSCO_COMMIT" "/*.sfz /LICENSE /Readme.txt \
      /Strings/Violin?Section/susVib/ /Strings/Viola?Section/susvib/ /Strings/Cello?Section/susvib/ \
      /Strings/Solo?Contrabass/SusVib/ /Strings/Solo?Violin/Arco?Vib/ /Brass/Trumpet/sus/ \
      /Brass/Tenor?Trombone/sus/ /Brass/F?Horn/sus/ /Brass/Tuba/sus/ /Woodwinds/Flute/susvib/ \
      /Woodwinds/Oboe/Vib/ /Woodwinds/Clarinet/susLong/ /Woodwinds/Bassoon/sus/" \
 && du -sh /src/sfz/* \
 && cd /tmp && python3 -I /src/build_content.py /src/music-content.json /music \
 && mkdir -p /music/licences \
 && cp /usr/share/doc/musescore-general-soundfont-lossless/copyright /music/licences/musescore-general-soundfont-copyright.txt \
 && cp /src/sfz/salamander-grand-piano/LICENSE /music/licences/salamander-grand-piano-LICENSE.txt \
 && cp /src/sfz/jrhodes3d/LICENSE /music/licences/jrhodes3d-LICENSE.txt \
 && cp /src/sfz/e-pianos/LICENSE /music/licences/greg-sullivan-e-pianos-LICENSE.txt \
 && cp /src/sfz/black-and-green-guitars/LICENSE /music/licences/karoryfer-black-and-green-guitars-LICENSE.txt \
 && cp /src/sfz/shinyguitar/LICENSE /music/licences/karoryfer-shinyguitar-LICENSE.txt \
 && cp /src/sfz/virtuosity-drums/LICENSE /music/licences/virtuosity-drums-LICENSE.txt \
 && cp /src/sfz/black-and-blue-basses/license /music/licences/karoryfer-black-and-blue-basses-LICENSE.txt \
 && cp /src/sfz/meatbass/LICENSE /music/licences/karoryfer-meatbass-LICENSE.txt \
 && cp /src/sfz/gogodze-phu-vol-ii/LICENSE /music/licences/karoryfer-gogodze-phu-vol-ii-LICENSE.txt \
 && cp /src/sfz/naked-drums/LICENSE /music/licences/naked-drums-LICENSE.txt \
 && cp /src/sfz/naked-drums/README.md /music/licences/naked-drums-README.md \
 && cp /src/sfz/vsco-2-ce/LICENSE /music/licences/vsco-2-ce-LICENSE.txt \
 && cp /src/sfz/vsco-2-ce/Readme.txt /music/licences/vsco-2-ce-Readme.txt \
 && rm -rf /src/sfz/black-and-blue-basses /src/sfz/meatbass /src/sfz/gogodze-phu-vol-ii /src/sfz/naked-drums \
      /src/sfz/vsco-2-ce \
 && du -sh /music

# The convolution device's recorded impulse responses (packages/schema/src/ir-content.json):
# tools/music/content/build_irs.py reads each source file out of its Zenodo archive by HTTP range
# requests (only those files are downloaded), or from tools/music/content/irs for sources that
# need a sign-in to download (the plates and spring, Freesound, kept there as published), checks
# its SHA-256, and writes irs.json and an ir_<name> folder each (zones.json, ir.flac). All are
# CC BY 4.0 or CC BY 3.0: the licence texts and the attribution it writes go to /music/licences.
# Merged into the music content folder.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS music-irs
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-numpy flac ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY packages/schema/src/ir-content.json /src/ir-content.json
COPY tools/music/content/build_irs.py /src/build_irs.py
COPY tools/music/content/irs/ /src/irs/
COPY tools/music/content/licences/ /irs/licences/
RUN cd /tmp && python3 -I /src/build_irs.py /src/ir-content.json /irs \
 && cp /src/irs/recordinghopkins/freesound-pack-11031-readme.txt /irs/licences/recordinghopkins-freesound-pack-11031-readme.txt \
 && du -sh /irs

# cf-live (tools/music/live): the live score player's core, C++ on cf-music's own DSP (no
# JUCE, no Tracktion), sounding as cf-music renders. Native: the cf-live CLI (renders through
# the real-time path, for the parity tests) and a check that render never allocates, run here
# against the image's content. Signalsmith Stretch and Linear (MIT) at cf-music's commits.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS music-live
ARG STRETCH_COMMIT=88061fd4eda56a2353c5d65c74aa3f4ccf76f9da
ARG LINEAR_COMMIT=7bb1c8f36794d6980080ce817c91f8da8fe56a66
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential cmake ninja-build git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN fetch() { \
      git init -q "$1" && git -C "$1" remote add origin "$2" \
      && git -C "$1" fetch -q --depth 1 origin "$3" && git -C "$1" checkout -q FETCH_HEAD \
      && test "$(git -C "$1" rev-parse HEAD)" = "$3"; \
    } \
 && fetch /src/stretch https://github.com/Signalsmith-Audio/signalsmith-stretch.git "$STRETCH_COMMIT" \
 && fetch /src/linear https://github.com/Signalsmith-Audio/linear.git "$LINEAR_COMMIT"
COPY packages/schema/src/device-content.json /src/device-content.json
COPY tools/music/src /src/music/src
COPY tools/music/live /src/music/live
COPY --from=music-content /music/ /tmp/music/
COPY --from=music-irs /irs/ /tmp/music/
RUN cmake -S /src/music/live -B /build -G Ninja -DCMAKE_BUILD_TYPE=Release -DSTRETCH_ROOT=/src/stretch \
      -DLINEAR_ROOT=/src/linear -DCF_DEVICE_CONTENT=/src/device-content.json \
 && cmake --build /build \
 && /build/cf-live-rttest && /build/cf-live-rttest --content /tmp/music \
 && cp /build/cf-live /cf-live && strip /cf-live && /cf-live version \
 && rm -rf /tmp/music

# cf-live for the browser: the studio view's AudioWorklet modules, a WASM build and a plain-JS
# build (wasm2js, no eval) for hosts whose CSP refuses WebAssembly, served from
# /usr/share/cuttingfloor/live. Emscripten output is the same on every architecture, so this
# runs on the build machine's own. The smoke test plays both in a bare worklet-like scope.
FROM --platform=$BUILDPLATFORM emscripten/emsdk:7.0.1@sha256:73aece2e0ab748487945ad117b79fc4d277e9f656e54fc800a9b1a0a6562715b AS music-live-web
ARG STRETCH_COMMIT=88061fd4eda56a2353c5d65c74aa3f4ccf76f9da
ARG LINEAR_COMMIT=7bb1c8f36794d6980080ce817c91f8da8fe56a66
RUN fetch() { \
      git init -q "$1" && git -C "$1" remote add origin "$2" \
      && git -C "$1" fetch -q --depth 1 origin "$3" && git -C "$1" checkout -q FETCH_HEAD \
      && test "$(git -C "$1" rev-parse HEAD)" = "$3"; \
    } \
 && fetch /src/stretch https://github.com/Signalsmith-Audio/signalsmith-stretch.git "$STRETCH_COMMIT" \
 && fetch /src/linear https://github.com/Signalsmith-Audio/linear.git "$LINEAR_COMMIT"
COPY packages/schema/src/device-content.json /src/device-content.json
COPY tools/music/src /src/music/src
COPY tools/music/live /src/music/live
RUN emcmake cmake -S /src/music/live -B /build -DCMAKE_BUILD_TYPE=Release -DSTRETCH_ROOT=/src/stretch \
      -DLINEAR_ROOT=/src/linear -DCF_DEVICE_CONTENT=/src/device-content.json \
 && cmake --build /build -j"$(nproc)" \
 && node /src/music/live/worklet/assemble.mjs /build /live \
 && node /src/music/live/worklet/smoke.mjs /live \
 && mkdir /live/licences \
 && cp /src/stretch/LICENSE.txt /live/licences/signalsmith-stretch-LICENSE.txt \
 && cp /src/linear/LICENSE.txt /live/licences/signalsmith-linear-LICENSE.txt \
 && ls -l /live

# Sound models for media.analyze sounds, media.listen and create.stems, exported to ONNX from
# their PyTorch checkpoints (tools/sounds/export-*.py) and checked against the originals there.
# ONNX files are the same on every architecture, so this stage runs on the build machine's own.
#   PretrainedSED frame_mn10 (MIT; arXiv 2409.09546): 447 AudioSet-strong sounds per 40 ms.
#   FlexSED (MIT; arXiv 2509.18606): sounds described in words, per 40 ms.
#   Demucs v4 htdemucs (MIT): drums, bass, other and vocals.
# Code at pinned commits, checkpoints checked against pinned SHA-256s.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS sound-models
ARG PRETRAINEDSED_COMMIT=1aa47e482f7e89904cba2338999345025d8b4e36
ARG SED_MN10_SHA256=4a0fe320d5369987b772394c51881fb20a602967e6842f72f3e5c8181065ece7
ARG FLEXSED_COMMIT=89aac3351e807de57c4fe3148d982922a3318e46
ARG FLEXSED_REVISION=eefe52b7ad686a9bc9f1f5dd0803e2c52171e128
ARG FLEXSED_SHA256=5ec9a9b67ae3e612810ce150de06cd517ff7c8b1c640ba39a1422aa1e9040c32
ARG DEMUCS_VERSION=4.0.1
ARG HTDEMUCS_SHA256=8726e21a993978c7ba086d3872e7608d7d5bfca646ca4aca459ffda844faa8b4
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv libgomp1 git curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY tools/sounds/requirements.txt /src/requirements.txt
RUN python3 -m venv /venv \
 && /venv/bin/pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu \
      torch==2.8.0 torchaudio==2.8.0 torchvision==0.23.0 \
 && /venv/bin/pip install --no-cache-dir -r /src/requirements.txt \
 && /venv/bin/pip install --no-cache-dir --no-deps "demucs==$DEMUCS_VERSION" openunmix==1.3.0
RUN git clone --filter=blob:none https://github.com/fschmid56/PretrainedSED /src/sed \
 && git -C /src/sed checkout "$PRETRAINEDSED_COMMIT" \
 && git clone --filter=blob:none https://github.com/JHU-LCAP/FlexSED /src/flexsed \
 && git -C /src/flexsed checkout "$FLEXSED_COMMIT" \
 && mkdir -p /ckpt /models/sounds \
 && curl -fsSL -o /ckpt/frame_mn10.pt https://github.com/fschmid56/PretrainedSED/releases/download/v0.0.1/frame_mn10_strong_1.pt \
 && echo "$SED_MN10_SHA256  /ckpt/frame_mn10.pt" | sha256sum -c - \
 && curl -fsSL -o /ckpt/flexsed.pt "https://huggingface.co/Higobeatz/FlexSED/resolve/$FLEXSED_REVISION/ckpts/flexsed_as.pt" \
 && echo "$FLEXSED_SHA256  /ckpt/flexsed.pt" | sha256sum -c - \
 && curl -fsSL -o /ckpt/htdemucs.th https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/955717e8-8726e21a.th \
 && echo "$HTDEMUCS_SHA256  /ckpt/htdemucs.th" | sha256sum -c -
COPY tools/sounds/export-sed.py tools/sounds/export-flexsed.py tools/sounds/export-demucs.py /src/
RUN cd /tmp && /venv/bin/python -I /src/export-sed.py /src/sed /ckpt/frame_mn10.pt frame_mn10 /models/sounds/sed-mn10.onnx \
 && /venv/bin/python -I /src/export-flexsed.py /src/flexsed /ckpt/flexsed.pt /models/sounds/flexsed.onnx \
 && /venv/bin/python -I /src/export-demucs.py /ckpt/htdemucs.th /models/sounds/htdemucs.onnx
# The CLAP text encoder FlexSED was trained with (laion/clap-htsat-unfused, Apache-2.0) in the
# Transformers.js layout, to turn the words of a media.listen query into its embedding, and the
# same checkpoint's audio encoder, which embeds sound library sounds into the space a
# sounds.list query is embedded in.
ARG CLAP_REVISION=c28f2883575e590e04d3146ff0713c2448d691ba
ARG CLAP_CONFIG_SHA256=39c6d90fe29cf2cce650dd5c92c38a1e35b130d9ce0bb98585222ad687ad979b
ARG CLAP_TOKENIZER_SHA256=dc239041d98de27ffc3975473a1a23e3db4c937b23c138c38bbc66588bd247e5
ARG CLAP_TOKENIZER_CONFIG_SHA256=2c964a338683aec3695ea37687271e75b40905233f5d2a5bbb9be8cb40c4d0a0
ARG CLAP_SPECIAL_TOKENS_SHA256=06e405a36dfe4b9604f484f6a1e619af1a7f7d09e34a8555eb0b77b66318067f
ARG CLAP_TEXT_ONNX_SHA256=6df7c51f2d78e236a03f2b816e613d538c815639d13644fe7c2124f439da9648
ARG CLAP_PREPROCESSOR_SHA256=9739f58296aa6f9ac18008fd0150fb2649bc554985fbde86d0a4041c882ac753
ARG CLAP_AUDIO_ONNX_SHA256=a1c2b43c44f71e0fa841a4b86700886c199bf87699ea45632c4d831bc6c88957
RUN dir=/models/Xenova/clap-htsat-unfused && mkdir -p "$dir/onnx" \
 && fetch() { \
      curl -fsSL -o "$dir/$1" "https://huggingface.co/Xenova/clap-htsat-unfused/resolve/$CLAP_REVISION/$1" \
      && echo "$2  $dir/$1" | sha256sum -c -; \
    } \
 && fetch config.json "$CLAP_CONFIG_SHA256" \
 && fetch tokenizer.json "$CLAP_TOKENIZER_SHA256" \
 && fetch tokenizer_config.json "$CLAP_TOKENIZER_CONFIG_SHA256" \
 && fetch special_tokens_map.json "$CLAP_SPECIAL_TOKENS_SHA256" \
 && fetch onnx/text_model.onnx "$CLAP_TEXT_ONNX_SHA256" \
 && fetch preprocessor_config.json "$CLAP_PREPROCESSOR_SHA256" \
 && fetch onnx/audio_model.onnx "$CLAP_AUDIO_ONNX_SHA256"

# Real-ESRGAN's compact general model, realesr-general-x4v3 (BSD-3-Clause, xinntao/Real-ESRGAN
# release v0.2.5.0), for create.upscaled: exported to ONNX with the stage above's PyTorch
# (tools/picture/export-realesrgan.py) at three denoise strengths, each a blend of the strong
# and weak-denoise checkpoints as Real-ESRGAN itself blends them. Checkpoints pinned by SHA-256.
FROM sound-models AS picture-models
ARG REALESRGAN_RELEASE=https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0
ARG REALESR_GENERAL_SHA256=8dc7edb9ac80ccdc30c3a5dca6616509367f05fbc184ad95b731f05bece96292
ARG REALESR_WDN_SHA256=1641f8c4464b9f097c9fdda5589273713f67cf59f3d909e0bd688f0cee269dca
COPY tools/picture/export-realesrgan.py /src/
RUN mkdir -p /ckpt /picture/upscale \
 && curl -fsSL -o /ckpt/x4v3.pth "$REALESRGAN_RELEASE/realesr-general-x4v3.pth" \
 && echo "$REALESR_GENERAL_SHA256  /ckpt/x4v3.pth" | sha256sum -c - \
 && curl -fsSL -o /ckpt/wdn-x4v3.pth "$REALESRGAN_RELEASE/realesr-general-wdn-x4v3.pth" \
 && echo "$REALESR_WDN_SHA256  /ckpt/wdn-x4v3.pth" | sha256sum -c - \
 && cd /tmp \
 && /venv/bin/python -I /src/export-realesrgan.py /ckpt/x4v3.pth /ckpt/wdn-x4v3.pth 0 /picture/upscale/realesr-general-x4v3-light.onnx \
 && /venv/bin/python -I /src/export-realesrgan.py /ckpt/x4v3.pth /ckpt/wdn-x4v3.pth 0.5 /picture/upscale/realesr-general-x4v3-medium.onnx \
 && /venv/bin/python -I /src/export-realesrgan.py /ckpt/x4v3.pth /ckpt/wdn-x4v3.pth 1 /picture/upscale/realesr-general-x4v3-strong.onnx

# sherpa-onnx's offline TTS for local voiceover (Kokoro voices; Apache-2.0, with espeak-ng
# built in) and its offline speaker diarisation for media.analyze speakers, the prebuilt release
# for each architecture, checked against pinned SHA-256s. The Kokoro model downloads on first
# use outside the image; the runtime stage ships it and the whisper models (tools/models), and the
# diarisation models ship in the image too (speech-models below).
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS tts
ARG TARGETARCH
ARG SHERPA_VERSION=v1.13.8
ARG SHERPA_AMD64_SHA256=c0bdb7907d3a74bba1d55d22bf4d9fa75586cf1530614ebe88a27b9118e015c4
ARG SHERPA_ARM64_SHA256=4e3734f82bc1379fd91f219f5869c7e9d03b7a4f7561907d8abca4849c51a789
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates bzip2 \
 && case "$TARGETARCH" in \
      amd64) asset=linux-x64-shared; sum=$SHERPA_AMD64_SHA256 ;; \
      arm64) asset=linux-aarch64-shared-cpu; sum=$SHERPA_ARM64_SHA256 ;; \
      *) echo "unsupported $TARGETARCH" && exit 1 ;; \
    esac \
 && curl -fsSL -o /sherpa.tar.bz2 "https://github.com/k2-fsa/sherpa-onnx/releases/download/$SHERPA_VERSION/sherpa-onnx-$SHERPA_VERSION-$asset.tar.bz2" \
 && echo "$sum  /sherpa.tar.bz2" | sha256sum -c - \
 && mkdir -p /src /opt/sherpa-onnx/bin /opt/sherpa-onnx/lib \
 && tar -xjf /sherpa.tar.bz2 -C /src --strip-components=1 \
 && cp /src/bin/sherpa-onnx-offline-tts /src/bin/sherpa-onnx-offline-speaker-diarization /opt/sherpa-onnx/bin/ \
 && cp -L /src/lib/libonnxruntime.so* /opt/sherpa-onnx/lib/ \
 && (/opt/sherpa-onnx/bin/sherpa-onnx-offline-tts --help >/dev/null 2>&1 || /opt/sherpa-onnx/bin/sherpa-onnx-offline-tts 2>&1 | grep -qi usage) \
 && /opt/sherpa-onnx/bin/sherpa-onnx-offline-speaker-diarization --help 2>&1 | grep -qi diarization

# all-MiniLM-L6-v2 (Apache-2.0) for skills.search: sentence embeddings on the CPU, int8 (about
# 23 MB), in the Transformers.js layout. It ships in the image; nothing downloads at run time, and
# without it search is keywords only. Pinned to a commit, every file checked against its SHA-256.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS skills-model
ARG MINILM_REVISION=751bff37182d3f1213fa05d7196b954e230abad9
ARG MINILM_CONFIG_SHA256=7135149f7cffa1a573466c6e4d8423ed73b62fd2332c575bf738a0d033f70df7
ARG MINILM_TOKENIZER_SHA256=da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0
ARG MINILM_TOKENIZER_CONFIG_SHA256=9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3
ARG MINILM_ONNX_SHA256=afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
 && dir=/models/Xenova/all-MiniLM-L6-v2 && mkdir -p "$dir/onnx" \
 && fetch() { \
      curl -fsSL -o "$dir/$1" "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/$MINILM_REVISION/$1" \
      && echo "$2  $dir/$1" | sha256sum -c -; \
    } \
 && fetch config.json "$MINILM_CONFIG_SHA256" \
 && fetch tokenizer.json "$MINILM_TOKENIZER_SHA256" \
 && fetch tokenizer_config.json "$MINILM_TOKENIZER_CONFIG_SHA256" \
 && fetch onnx/model_quantized.onnx "$MINILM_ONNX_SHA256"

# SigLIP2 base (Apache-2.0; google/siglip2-base-patch16-224, as ONNX by onnx-community) for
# media.search: the vision tower embeds each media's frames to pick keyframes, the text tower embeds
# criteria for local similarity. Full-precision vision and fp16 text: their int8 builds move
# embeddings too far (cosine 0.73 and as low as 0.77 to the originals). Pinned by revision and SHA-256.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS search-models
ARG SIGLIP2_REVISION=ba1f3b0843f24bc5417d38e19c37b287d719b2f4
ARG SIGLIP2_CONFIG_SHA256=e43a9f7692d3819886a82cb2097048258d444f123c67d37ec825f9345b019cf2
ARG SIGLIP2_PREPROCESSOR_SHA256=9b36b57ebaf20f09bf4c22100ccc21877ea6bfe5aead0c00c59f8af8ccefacfc
ARG SIGLIP2_TOKENIZER_SHA256=cb9140fae3ac5122c972d37adf83e1248471a38147ad76f8215c8872c6fd8322
ARG SIGLIP2_TOKENIZER_CONFIG_SHA256=7c3a247599e741bceba1a3fe0285aea88d1044dc1fad2caa1e48cdd9fd25f630
ARG SIGLIP2_SPECIAL_TOKENS_SHA256=baec30ea10906f16adb8c18af7a34023002c1746542612b8b41c9f09e1351351
ARG SIGLIP2_VISION_SHA256=c0573e3f4140c3a7c4e9cc5912bd6b26a033b46a6a8e8af26cbea262b163bcad
ARG SIGLIP2_TEXT_SHA256=711da56ada0a4aa11c7dd3320df741081a3cae4f0ae1b5e5c6d5b294738d0eb0
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && dir=/models/onnx-community/siglip2-base-patch16-224-ONNX && mkdir -p "$dir/onnx" \
 && fetch() { \
      curl -fsSL -o "$dir/$1" "https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX/resolve/$SIGLIP2_REVISION/$1" \
      && echo "$2  $dir/$1" | sha256sum -c -; \
    } \
 && fetch config.json "$SIGLIP2_CONFIG_SHA256" \
 && fetch preprocessor_config.json "$SIGLIP2_PREPROCESSOR_SHA256" \
 && fetch tokenizer.json "$SIGLIP2_TOKENIZER_SHA256" \
 && fetch tokenizer_config.json "$SIGLIP2_TOKENIZER_CONFIG_SHA256" \
 && fetch special_tokens_map.json "$SIGLIP2_SPECIAL_TOKENS_SHA256" \
 && fetch onnx/vision_model.onnx "$SIGLIP2_VISION_SHA256" \
 && fetch onnx/text_model_fp16.onnx "$SIGLIP2_TEXT_SHA256"

# RNNoise models for the voice_denoise effect (FFmpeg arnndn), pinned by commit and SHA-256:
# beguiling-drafter keeps voice (laughs, breaths), somnolent-hogwash keeps speech only.
# GregorR/rnnoise-models: the models are not subject to copyright; RNNoise itself is BSD.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS denoise-models
ARG RNNOISE_MODELS=https://raw.githubusercontent.com/GregorR/rnnoise-models/3eee541a283fd3b8f81b85b1748e3b9ccbefa04d
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/* && mkdir -p /models/rnnoise \
 && curl -fsSL -o /models/rnnoise/bd.rnnn "$RNNOISE_MODELS/beguiling-drafter-2018-08-30/bd.rnnn" \
 && curl -fsSL -o /models/rnnoise/sh.rnnn "$RNNOISE_MODELS/somnolent-hogwash-2018-09-01/sh.rnnn" \
 && printf '%s  %s\n' \
      ae3f7411e1e6a884f839a4a145c394408398f09854dbc1216ee02faafc98a17b /models/rnnoise/bd.rnnn \
      70bb6685eb0c2a1d18e2918dca3fbfbd39317010b1802eb1b6ea73a92f3fdec0 /models/rnnoise/sh.rnnn \
    | sha256sum -c -

# Speech facts on the CPU, run by packages/engine/src/sound-worker.ts on ONNX Runtime: Silero
# VAD v6.2.3 (MIT, snakers4/silero-vad) for speech probability, and wav2vec2-base-960h
# (Apache-2.0, facebook/wav2vec2-base-960h, as the Transformers.js ONNX export) for aligning
# transcript words to the sound. For who speaks when (sherpa-onnx speaker diarisation):
# pyannote/segmentation-3.0 (MIT, CNRS) and 3D-Speaker ERes2Net trained on VoxCeleb (Apache-2.0,
# Alibaba), both as sherpa-onnx's own ONNX exports from its GitHub releases. They ship in the
# image; each file pinned and checked.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS speech-models
ARG SILERO_COMMIT=5cd7945676eb32225748052e2e6a0580e4686a08
ARG SILERO_SHA256=1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3
ARG W2V_REVISION=a19f851b3d42865797e410752b4c570c871e4825
ARG W2V_SHA256=e46614273f03ff4b87923a965e417fa72004825522cb007c9c25633b8475490d
ARG W2V_VOCAB_SHA256=4178db26b3c7570f6a47f14ac6a1c7b32950b8c2800fb097287e53776934f1c5
ARG SHERPA_MODELS=https://github.com/k2-fsa/sherpa-onnx/releases/download
ARG PYANNOTE_TAR_SHA256=24615ee884c897d9d2ba09bb4d30da6bb1b15e685065962db5b02e76e4996488
ARG PYANNOTE_SHA256=220ad67ca923bef2fa91f2390c786097bf305bceb5e261d4af67b38e938e1079
# The speaker model comes from its Hugging Face repository at a fixed revision: the copy on the
# sherpa-onnx release page was replaced in place on 2026-11-19 (a different file under the same
# name), which a release asset allows and a revision does not.
ARG ERES2NET_REVISION=0743f301363dec56491a490f6d6cbc9d67f9a3bf
ARG ERES2NET_SHA256=c59158379255ad66e161679cca6af8d52d51e389e3224ab7d7a7baae295c2db5
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates bzip2 \
 && curl -fsSL -o /pyannote.tar.bz2 "$SHERPA_MODELS/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2" \
 && echo "$PYANNOTE_TAR_SHA256  /pyannote.tar.bz2" | sha256sum -c - \
 && mkdir -p /models /pyannote && tar -xjf /pyannote.tar.bz2 -C /pyannote --strip-components=1 \
 && cp /pyannote/model.onnx /models/pyannote-segmentation-3.0.onnx \
 && echo "$PYANNOTE_SHA256  /models/pyannote-segmentation-3.0.onnx" | sha256sum -c - \
 && curl -fsSL -o /models/3dspeaker-eres2net-sv-en-voxceleb-16k.onnx "https://huggingface.co/csukuangfj/speaker-embedding-models/resolve/$ERES2NET_REVISION/3dspeaker_speech_eres2net_sv_en_voxceleb_16k.onnx" \
 && echo "$ERES2NET_SHA256  /models/3dspeaker-eres2net-sv-en-voxceleb-16k.onnx" | sha256sum -c - \
 && mkdir -p /models/wav2vec2-base-960h \
 && curl -fsSL -o /models/silero-vad-v6.2.3.onnx "https://raw.githubusercontent.com/snakers4/silero-vad/$SILERO_COMMIT/src/silero_vad/data/silero_vad.onnx" \
 && echo "$SILERO_SHA256  /models/silero-vad-v6.2.3.onnx" | sha256sum -c - \
 && curl -fsSL -o /models/wav2vec2-base-960h/model.onnx "https://huggingface.co/Xenova/wav2vec2-base-960h/resolve/$W2V_REVISION/onnx/model.onnx" \
 && echo "$W2V_SHA256  /models/wav2vec2-base-960h/model.onnx" | sha256sum -c - \
 && curl -fsSL -o /models/wav2vec2-base-960h/vocab.json "https://huggingface.co/Xenova/wav2vec2-base-960h/resolve/$W2V_REVISION/vocab.json" \
 && echo "$W2V_VOCAB_SHA256  /models/wav2vec2-base-960h/vocab.json" | sha256sum -c -

# MLT 7.30's avformat and core modules, rebuilt from the same upstream release Debian ships with
# one fix each:
# - tools/mlt/consumer-start-race.patch (avformat): its consumer started its thread before
#   marking itself running, so on a busy machine the thread could look first, end, and melt
#   rendered no frames (or never ended).
# - tools/mlt/timeremap-release.patch (core): the timeremap link of a retimed clip held its last
#   source frame until the render ended, which kept that source's decoder open: every
#   speed-changed clip a render reached stayed in memory to the end.
# Only libmltavformat.so and libmltcore.so are built and replace Debian's; the rest of MLT stays
# Debian's. The release tarball is pinned by SHA-256. Also the test-only thread-delay shim
# (tools/mlt/thread-delay.c) that makes the race happen on demand.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS mlt-avformat
ARG MLT_VERSION=7.30.0
ARG MLT_SHA256=c802a5fdc16324f6c69273d0bb9718d30c2f635422e171ee01c0e7745e0e793c
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential cmake pkg-config patch curl ca-certificates \
      libavformat-dev libavcodec-dev libavfilter-dev libavdevice-dev libswscale-dev \
      libswresample-dev libavutil-dev \
 && curl -fsSL -o /mlt.tar.gz "https://github.com/mltframework/mlt/releases/download/v$MLT_VERSION/mlt-$MLT_VERSION.tar.gz" \
 && echo "$MLT_SHA256  /mlt.tar.gz" | sha256sum -c - \
 && mkdir /src && tar -xzf /mlt.tar.gz -C /src --strip-components=1
COPY tools/mlt/consumer-start-race.patch tools/mlt/timeremap-release.patch tools/mlt/thread-delay.c /patches/
RUN cd /src && patch -p1 < /patches/consumer-start-race.patch \
 && patch -p1 < /patches/timeremap-release.patch \
 && off=$(grep -o '^option(MOD_[A-Z0-9_]*' CMakeLists.txt | sed 's/option(//; s/$/=OFF/; s/^/-D/' | tr '\n' ' ') \
 && cmake -S /src -B /build -DCMAKE_BUILD_TYPE=Release -DCLANG_FORMAT=OFF -DBUILD_TESTING=OFF $off -DMOD_AVFORMAT=ON \
 && cmake --build /build -j"$(nproc)" --target mltavformat mltcore \
 && mkdir /out && cp "$(find /build -name libmltavformat.so)" "$(find /build -name libmltcore.so)" /out/ \
 && strip /out/libmltavformat.so /out/libmltcore.so \
 && gcc -O2 -shared -fPIC -o /out/thread-delay.so /patches/thread-delay.c -ldl

# Picture models for selections, run on ONNX Runtime by packages/engine/src/select-worker.ts,
# each file pinned and checked:
#   EdgeTAM (Apache-2.0, facebook/EdgeTAM) for create.cutout with a region: an item from its
#   bounds, followed through a video. The video graphs (encoder, decoder, memory encoder and
#   memory attention) are jax-image-tools/edgetam-video-onnx (Apache-2.0); the two tensors those
#   graphs leave to the caller (temporal positions, no-memory embedding) are read from the
#   checkpoint they were exported from, yonigozlan/EdgeTAM-hf (Apache-2.0).
#   LaMa big-lama (Apache-2.0, advimman/lama) as Carve/LaMa-ONNX (Apache-2.0), 512 x 512, for
#   clip.set_mask mode fill.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS select-models
ARG EDGETAM_ONNX_REVISION=8ca3d3e4169938e65b552cdf14542fde25e8badb
ARG EDGETAM_ENCODER_SHA256=57fe1a2b3d500813fe4987c4209b856920f187ab0b7723d81586b607ea2cffc1
ARG EDGETAM_DECODER_SHA256=ee24ee1cae6ecc71889912c1893e08b09f645bb63875108ccd180f7218a3647d
ARG EDGETAM_MEMENC_SHA256=035b30f8fb1f7c99211ada6eb9d72f0819de819ef94310b14e8147dc97f120ec
ARG EDGETAM_MEMATT_SHA256=6477d775639905945949508c08a2c652d01e5933c0eb00a02225ae5f6aa1602c
ARG EDGETAM_HF_REVISION=c266ce53b3fc00f0f495b583f6a116c4e57f53bb
ARG EDGETAM_HF_SHA256=8858f8e4757b0b96dab8763f296ecffd845efbbbf698f64163cfa20a63d5fff4
ARG LAMA_REVISION=c3c0c9e468934d62e79c329e35d82dd09ff8c444
ARG LAMA_SHA256=1faef5301d78db7dda502fe59966957ec4b79dd64e16f03ed96913c7a4eb68d6
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates python3 \
 && rm -rf /var/lib/apt/lists/*
COPY tools/vision/edgetam-constants.py /src/edgetam-constants.py
RUN dir=/models/edgetam && mkdir -p "$dir" \
 && fetch() { \
      curl -fsSL -o "$dir/$1.onnx" "https://huggingface.co/jax-image-tools/edgetam-video-onnx/resolve/$EDGETAM_ONNX_REVISION/$1.onnx" \
      && echo "$2  $dir/$1.onnx" | sha256sum -c -; \
    } \
 && fetch vision_encoder "$EDGETAM_ENCODER_SHA256" \
 && fetch mask_decoder "$EDGETAM_DECODER_SHA256" \
 && fetch memory_encoder "$EDGETAM_MEMENC_SHA256" \
 && fetch memory_attention "$EDGETAM_MEMATT_SHA256" \
 && curl -fsSL -o /edgetam.safetensors "https://huggingface.co/yonigozlan/EdgeTAM-hf/resolve/$EDGETAM_HF_REVISION/model.safetensors" \
 && echo "$EDGETAM_HF_SHA256  /edgetam.safetensors" | sha256sum -c - \
 && python3 -I /src/edgetam-constants.py /edgetam.safetensors "$dir/weights.json" \
 && rm /edgetam.safetensors \
 && curl -fsSL -o /models/lama-512.onnx "https://huggingface.co/Carve/LaMa-ONNX/resolve/$LAMA_REVISION/lama_fp32.onnx" \
 && echo "$LAMA_SHA256  /models/lama-512.onnx" | sha256sum -c -

FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg melt frei0r-plugins tini fontconfig \
      fonts-dejavu-core fonts-inter fonts-montserrat fonts-open-sans fonts-lato fonts-bebas-neue \
      fonts-lobster fonts-comic-neue fonts-firacode fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji chromium bzip2 zip libatomic1 \
 && rm -rf /var/lib/apt/lists/* \
 # Web font copies are useless to libass, and Montserrat ships twice; one TrueType set stays.
 && find /usr/share/fonts -name '*.woff*' -delete && rm -rf /usr/share/fonts/opentype/montserrat \
 && fc-cache -f \
 && fc-list : family | grep -q '^Inter' \
 && fc-list ':charset=65e5 672c' family | grep -q 'CJK' \
 && ffmpeg -hide_banner -encoders | grep -q prores_ks \
 && melt -query transitions | grep -q qtblend \
 && melt -query filters | grep -q rotoscoping \
 && melt -query filters | grep -q frei0r.c0rners \
 && ffmpeg -hide_banner -filters | grep -q vidstabtransform \
 && ffmpeg -hide_banner -filters | grep -q arnndn \
 && chromium --version
COPY --from=whisper /src/build/bin/whisper-cli /usr/local/bin/whisper-cli
COPY --from=tts /opt/sherpa-onnx /opt/sherpa-onnx
RUN ln -s /opt/sherpa-onnx/bin/sherpa-onnx-offline-tts /usr/local/bin/sherpa-onnx-offline-tts \
 && ln -s /opt/sherpa-onnx/bin/sherpa-onnx-offline-speaker-diarization /usr/local/bin/sherpa-onnx-offline-speaker-diarization
COPY --from=vision /cf-vision /usr/local/bin/cf-vision
COPY --from=vision /yunet.onnx /usr/share/cuttingfloor/models/face_detection_yunet_2023mar.onnx
COPY --from=vision /models/ /usr/share/cuttingfloor/models/
COPY --from=vision /opt/onnxruntime/lib/ /opt/onnxruntime/lib/
COPY --from=vision /cf-segment /usr/local/bin/cf-segment
COPY --from=skills-model /models/ /usr/share/cuttingfloor/models/
COPY --from=denoise-models /models/ /usr/share/cuttingfloor/models/
COPY --from=speech-models /models/ /usr/share/cuttingfloor/models/
COPY --from=sound-models /models/ /usr/share/cuttingfloor/models/
COPY --from=search-models /models/ /usr/share/cuttingfloor/models/
COPY --from=picture-models /picture/ /usr/share/cuttingfloor/models/
COPY --from=mlt-avformat /out/libmltavformat.so /out/libmltcore.so /tmp/
RUN dest="$(dirname "$(find /usr/lib -path '*/mlt-7/libmltavformat.so' | head -1)")" \
 && test -n "$dest" && mv /tmp/libmltavformat.so /tmp/libmltcore.so "$dest/" \
 && melt -query consumers | grep -q avformat && melt -query producers | grep -q avformat \
 && melt -query links | grep -q timeremap && melt -query producers | grep -q color
COPY --from=select-models /models/ /usr/share/cuttingfloor/models/
COPY --from=music-engine /cf-music /usr/local/bin/cf-music
COPY --from=music-content /music/ /usr/share/cuttingfloor/music/
COPY --from=music-irs /irs/ /usr/share/cuttingfloor/music/
COPY --from=music-engine /licences/ /usr/share/cuttingfloor/music/licences/
COPY --from=music-live /cf-live /usr/local/bin/cf-live
COPY --from=music-live-web /live/ /usr/share/cuttingfloor/live/
# Chromium for the sandbox (create.motion, create.still), only ever started by the
# motion-worker role through this wrapper, which keeps its sandbox on and its network off.
COPY tools/motion/cf-chromium /usr/local/bin/cf-chromium
RUN cf-vision 2>&1 | grep -q usage && cf-segment 2>&1 | grep -q usage && cf-music version | grep -q tracktion_engine \
 && cf-live version | grep -q cf_live
# MLT's Qt modules (qtblend) need a display variable to load; Qt itself renders offscreen.
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true QT_QPA_PLATFORM=offscreen DISPLAY=:0 \
    PUPPETEER_SKIP_DOWNLOAD=1
RUN corepack enable
WORKDIR /app

FROM base AS build
# The pnpm store is a BuildKit cache mount: warm locally, empty on a fresh CI runner even when
# layers come from cache, so installs prefer the store but may download.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --prefer-offline --frozen-lockfile
# Every skill's vector, from the model above, so the server embeds only the query. Fails without
# the model; the server re-embeds any skill whose text no longer matches its stored hash.
RUN node packages/skills/scripts/write-vectors.ts

# Test-only and quick: the music engine's tests alone, without the rest of the image
# (`docker build --target music-test .`). `--target test` runs them as well, with everything else.
FROM node:24-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS music-test
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libatomic1 libfreetype6 libfontconfig1 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=music-engine /cf-music /usr/local/bin/cf-music
COPY --from=music-content /music/ /usr/share/cuttingfloor/music/
COPY --from=music-irs /irs/ /usr/share/cuttingfloor/music/
COPY --from=music-engine /licences/ /usr/share/cuttingfloor/music/licences/
COPY --from=music-live /cf-live /usr/local/bin/cf-live
COPY --from=music-live-web /live/ /usr/share/cuttingfloor/live/
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true PUPPETEER_SKIP_DOWNLOAD=1
RUN corepack enable
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --prefer-offline --frozen-lockfile
ENV CUTTINGFLOOR_REQUIRE_ENGINES=1
RUN pnpm exec vitest run packages/engine/test/music

# Test-only: the tiny and small whisper models, the Kokoro voice model and a laughter recording, from our own
# image (tools/testmodels), pinned by digest. Fetching them from Hugging Face, GitHub releases and
# Wikimedia on every build failed the build whenever a 350 MB download dropped.
FROM ghcr.io/mvp2o-ai/cuttingfloor:testmodels-v2@sha256:939f502747dc51ab9de88c5a6a5788a2ba41cbfc4c7f5edee0a211507ebaeb77 AS testmodels

# Test-only: espeak-ng speaks the transcript fixtures.
FROM build AS testenv
USER root
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng \
 && rm -rf /var/lib/apt/lists/*
COPY --from=testmodels /opt/models /opt/models
COPY --from=mlt-avformat /out/thread-delay.so /opt/models/thread-delay.so
ENV CUTTINGFLOOR_MODELS=/opt/models

# `docker build --target test .` runs lint, typecheck and every test, engine tests included.
FROM testenv AS test
# Slower CI hosts may relax the preview latency budget by this factor.
ARG CUTTINGFLOOR_BENCH_SCALE=1
ENV CUTTINGFLOOR_REQUIRE_ENGINES=1 CUTTINGFLOOR_BENCH_SCALE=$CUTTINGFLOOR_BENCH_SCALE
RUN pnpm check

FROM build AS prod
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    rm -rf node_modules packages/*/node_modules apps/*/node_modules \
 && pnpm install --prefer-offline --frozen-lockfile --prod

# The whisper and Kokoro models, from our own image (tools/models), pinned by digest: nothing
# downloads a model at run time, so a new server or data root transcribes and speaks at once.
FROM ghcr.io/mvp2o-ai/cuttingfloor:models-v1@sha256:acfc03611cfbf231f032ebe1a8c5b041c874b60b89a50d662061df7dc04a806e AS models

FROM base AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 CUTTINGFLOOR_DATA=/data CUTTINGFLOOR_MEDIA_ROOTS=/media,/samples \
    CUTTINGFLOOR_MODELS=/usr/share/cuttingfloor/models
COPY --from=models /models /usr/share/cuttingfloor/models
COPY --from=prod --chown=node:node /app /app
# Sample media so a first run can import, edit and export with nothing mounted.
RUN mkdir -p /samples \
 && ffmpeg -v error -f lavfi -i testsrc2=size=1920x1080:rate=25 -f lavfi -i sine=frequency=440:beep_factor=4 \
      -t 10 -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -c:a aac -shortest /samples/sample.mp4 \
 && ffmpeg -v error -f lavfi -i "color=c=0x1d3557:size=1920x1080,drawbox=x=160:y=440:w=1600:h=200:color=0xe63946:t=fill" \
      -frames:v 1 /samples/card.png
RUN chmod +x apps/cli/src/main.ts \
 && ln -s /app/apps/cli/src/main.ts /usr/local/bin/cuttingfloor \
 && mkdir -p /data /media /exports && chown node:node /data /media /exports
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["cuttingfloor", "serve"]
