#!/bin/sh
# Everything after recap.cjs for one chat folder: ./build.sh data/<name>  ->  <dir>/web/ (the live museum) and <dir>/poster.jpg (what the bot posts)
# ./build.sh data/<name> film also renders <dir>/museum.mp4, five times the work, for whoever wants a file.
set -e; cd "$(dirname "$0")"; d=$1
node curate.cjs "$d"; node draw.cjs "$d"; python3 paint.py "$d"; node gen/sheet.js "$d"
if [ "$2" = film ]; then node gen/museum.js "$d"; else rm -f "$d/museum.mp4"; fi
node gen/museum.js "$d" cues; node gen/museum.js "$d" poster; python3 sound.py "$d"; node pack.cjs "$d"
