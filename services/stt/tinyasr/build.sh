#!/usr/bin/env bash
# Build on a Linux amd64 host, then copy the resulting directory to each worker.
set -euo pipefail
cd "$(dirname "$0")"
rev=c2e03f26442ab2e4b9e14c3919a85eede2f86d84
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
dest="$PWD/dist"
git clone -q --depth=1 --filter=blob:none --no-checkout https://github.com/dkaraush/tinyasr.git "$work"
git -C "$work" fetch --depth=1 --filter=blob:none origin "$rev"
git -C "$work" checkout FETCH_HEAD -- src LICENSE models/{ja.tzf,vi.tzf,en-es-it-pt.tzf,tinylid.bin,silero_vad.onnx}.gz
mkdir -p "$dest"
# Use generic CPU instructions. TinyASR selects SIMD kernels at runtime.
rustc --edition=2024 --crate-name tinyasr --crate-type rlib --cfg 'feature="std"' -O "$work/src/lib.rs" -o "$work/libtinyasr.rlib"
rustc --edition=2024 --test main.rs --extern tinyasr="$work/libtinyasr.rlib" -o "$work/tests"
"$work/tests"
rustc --edition=2024 -O main.rs --extern tinyasr="$work/libtinyasr.rlib" -o "$dest/hq-tinyasr"
for file in "$work"/models/*.gz; do
  gzip -dc "$file" > "$dest/$(basename "$file" .gz)"
done
cp "$work/LICENSE" "$dest/LICENSE-TinyASR"
printf '%s\n' "$rev" > "$dest/revision"
