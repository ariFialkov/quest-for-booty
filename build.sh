#!/bin/bash
# Assembles the uploadable game into ./build (there is no compile step: the game is plain HTML, CSS and JS).
set -e
cd "$(dirname "$0")"
rm -rf build && mkdir build
cp -R index.html manifest.json sw.js css js fonts icons vendor build/
find build -name '.DS_Store' -delete
echo "Built $(find build -type f | wc -l | tr -d ' ') files into $(pwd)/build"
