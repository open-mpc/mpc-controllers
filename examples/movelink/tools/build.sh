#!/bin/sh
# Cross-compile module/dsp.so for the Move (aarch64) in a Debian cross-gcc container.
# SCHWUNG: a checkout of github.com/charlesvestal/schwung (for plugin_api_v1.h). IMG: any image with aarch64-linux-gnu-gcc;
# without it, tools/Dockerfile is built and used.
set -e
cd "$(dirname "$0")/.."
if [ -z "$IMG" ]; then IMG=movelink-build; docker build -q -t "$IMG" - < tools/Dockerfile; fi
SCHWUNG=${SCHWUNG:-$HOME/schwung}
docker run --rm -v "$PWD":/w -v "$SCHWUNG/src/host":/api:ro -w /w "$IMG" \
  aarch64-linux-gnu-gcc -O2 -Wall -Wextra -shared -fPIC -I/api -o module/dsp.so module/src/dsp.c -lpthread
file module/dsp.so
