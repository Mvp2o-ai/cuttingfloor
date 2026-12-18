# SPDX-License-Identifier: AGPL-3.0-only OR MIT
# Copyright (c) 2026 Ken Wiltshire
cmake_minimum_required(VERSION 3.22)
project(cf_live VERSION 1.0.0 LANGUAGES CXX)

# The live player core: C++20, the standard library and cf-music's own DSP (../src/dsp.h,
# ../src/sources.h). STRETCH_ROOT and LINEAR_ROOT (Signalsmith Stretch and Linear, MIT; the
# commits the Dockerfile pins for cf-music) add clip stretching; without them a clip with
# stretch_to is refused. Native: the library, the cf-live CLI and the real-time test.
# Emscripten (emcmake): the two AudioWorklet modules, WASM and plain JS.

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

set(STRETCH_ROOT "" CACHE PATH "signalsmith-stretch checkout")
set(LINEAR_ROOT "" CACHE PATH "signalsmith linear checkout")
set(CF_DEVICE_CONTENT "${CMAKE_CURRENT_SOURCE_DIR}/../../../packages/schema/src/device-content.json"
    CACHE FILEPATH "device-content.json, for the built-in manifest")

# The built-in manifest's source, as a string literal.
file(READ "${CF_DEVICE_CONTENT}" CF_DEVICE_CONTENT_TEXT)
file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/gen/default_manifest.inc"
     "static const char* CF_LIVE_DEVICE_CONTENT = R\"cfjson(${CF_DEVICE_CONTENT_TEXT})cfjson\";\n")

add_library(cf_live_core STATIC src/engine.cpp src/capi.cpp)
target_include_directories(cf_live_core PUBLIC include PRIVATE src "${CMAKE_CURRENT_BINARY_DIR}/gen")
if(STRETCH_ROOT AND LINEAR_ROOT)
  target_include_directories(cf_live_core PRIVATE "${STRETCH_ROOT}/include" "${LINEAR_ROOT}/include")
  target_compile_definitions(cf_live_core PRIVATE CF_LIVE_STRETCH=1)
endif()

if(NOT EMSCRIPTEN)
  add_executable(cf-live src/cli.cpp)
  target_include_directories(cf-live PRIVATE src)
  target_compile_definitions(cf-live PRIVATE CF_LIVE_VERSION="${PROJECT_VERSION}")
  target_link_libraries(cf-live PRIVATE cf_live_core)

  # Fails if render allocates or frees: global operator new and delete are trapped around it.
  add_executable(cf-live-rttest test/rttest.cpp)
  target_include_directories(cf-live-rttest PRIVATE src)
  target_link_libraries(cf-live-rttest PRIVATE cf_live_core)
else()
  # Worklet builds: no file system, no main loop, the core's C functions exported.
  set(CF_EXPORTS "['_cf_live_create','_cf_live_destroy','_cf_live_set_manifest','_cf_live_prepare','_cf_live_missing','_cf_live_add_instrument','_cf_live_add_zone','_cf_live_add_media','_cf_live_drop_unused','_cf_live_commit','_cf_live_render','_cf_live_start','_cf_live_stop','_cf_live_collect','_cf_live_status','_malloc','_free']")
  set(CF_EM_FLAGS
      -sENVIRONMENT=shell -sMODULARIZE=1 -sEXPORT_NAME=createCfLive -sFILESYSTEM=0 -sINVOKE_RUN=0
      -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sDYNAMIC_EXECUTION=0 -sTEXTDECODER=1 -sGROWABLE_ARRAYBUFFERS=0
      "-sEXPORTED_FUNCTIONS=${CF_EXPORTS}" "-sEXPORTED_RUNTIME_METHODS=['HEAPF32','HEAPU8','HEAP32','HEAPF64','UTF8ToString','stringToUTF8','lengthBytesUTF8']"
      -fexceptions -O3)
  target_compile_options(cf_live_core PRIVATE -fexceptions -O3)

  add_executable(cf-live-wasm src/em_main.cpp)
  target_link_libraries(cf-live-wasm PRIVATE cf_live_core)
  target_compile_options(cf-live-wasm PRIVATE -fexceptions -O3)
  target_link_options(cf-live-wasm PRIVATE ${CF_EM_FLAGS} -sWASM=1)
  set_target_properties(cf-live-wasm PROPERTIES OUTPUT_NAME cf-live SUFFIX ".js")

  add_executable(cf-live-js src/em_main.cpp)
  target_link_libraries(cf-live-js PRIVATE cf_live_core)
  target_compile_options(cf-live-js PRIVATE -fexceptions -O3)
  target_link_options(cf-live-js PRIVATE ${CF_EM_FLAGS} -sWASM=0)
  set_target_properties(cf-live-js PROPERTIES OUTPUT_NAME cf-live-asm SUFFIX ".js")
endif()
