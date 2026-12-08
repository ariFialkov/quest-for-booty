#!/bin/bash
# Assembles the uploadable game into ./build (there is no compile step: the game is plain HTML, CSS and JS).
#   ./build.sh          build against the Rollerz testing environment (what beta uploads must use)
#   ./build.sh --prod   build against the Rollerz production environment
set -e
cd "$(dirname "$0")"
rm -rf build && mkdir build
cp -R index.html manifest.json css js fonts icons vendor build/
find build -name '.DS_Store' -delete
if [ "$1" = "--prod" ]; then
  sed -i.bak 's#https://test\.rollerz\.dev/#https://prod.rollerz.dev/#g' build/index.html && rm build/index.html.bak
  grep -q 'test\.rollerz\.dev' build/index.html && { echo "Could not switch the SDK to production"; exit 1; }
  echo "Environment: PRODUCTION"
else
  echo "Environment: testing"
fi
echo "Built $(find build -type f | wc -l | tr -d ' ') files into $(pwd)/build"
