#!/bin/sh
# Install module/ on the Move. Every deploy gets a build stamp: the .mjs files are installed under stamped names (so a
# cached or suspended old copy can never be picked up) and ui.js shows the stamp on screen for ~2 s after launch.
# module.json has suspend_keeps_js: Back only SUSPENDS MoveLink (the link stays up) and re-picking it resumes the OLD code. After a deploy
# exit it fully (Shift+Back) before launching, and check the build stamp on the screen.
set -e
cd "$(dirname "$0")/.."
MOVE=${MOVE:-move}
D=/data/UserData/schwung/modules/overtake
B=$(date +%H%M%S)
T=$(mktemp -d)
cp module/module.json module/dsp.so "$T/"
for f in qlinks palette surface; do cp module/$f.mjs "$T/$f.$B.mjs"; done
sed -i "s#from './palette.mjs'#from './palette.$B.mjs'#" "$T/surface.$B.mjs"
sed -e "s#'./surface.mjs'#'./surface.$B.mjs'#" -e "s#'./qlinks.mjs'#'./qlinks.$B.mjs'#" -e "s#__BUILD__#$B#" module/ui.js > "$T/ui.js"
(cd "$T" && tar cf - .) | ssh "$MOVE" "rm -rf $D/movelink.new; mkdir $D/movelink.new && tar xf - -C $D/movelink.new && rm -rf $D/movelink && mv $D/movelink.new $D/movelink"
rm -rf "$T"
echo "deployed build $B  (exit MoveLink fully with Shift+Back, then launch it; the stamp should read $B)"
