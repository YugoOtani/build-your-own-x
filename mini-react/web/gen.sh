#!/bin/sh
# minix をビルドしてから、ui/*.mx を変換して ui/*.mx.ts（.mx の隣）に書き出す
set -e
cd "$(dirname "$0")"

# 1. minix をビルドする（Haskell のソースが変わっていなければ ghc は何もしない）
(cd ../minix && ghc -O -outputdir build Main.hs -o minix > /dev/null)

# 2. ui/*.mx を変換する
for f in ui/*.mx; do
  out="$f.ts"   # ui/App.mx → ui/App.mx.ts（.mx の隣に置く）
  # 一時ファイルに書いてから置き換える（失敗したら前回の結果を残す）
  if ../minix/minix < "$f" > "$out.tmp"; then
    mv "$out.tmp" "$out"
  else
    rm -f "$out.tmp"
    echo "minix: $f の変換に失敗しました" >&2
    exit 1
  fi
done