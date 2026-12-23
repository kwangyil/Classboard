#!/bin/sh
# 사용법: ./tools/bump-version.sh 20261224-1
# index.html의 css/js ?v= 값을 한 번에 바꾼다
set -e
[ -n "$1" ] || { echo "버전을 넣어주세요. 예: 20261224-1"; exit 1; }
cd "$(dirname "$0")/.."
sed -i -E "s/\?v=[0-9A-Za-z._-]+/?v=$1/g" index.html
grep -n "?v=" index.html
