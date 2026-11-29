# movelink: an Ableton Move as a control surface for an MPC Live III

A [Schwung](https://github.com/charlesvestal/schwung) overtake module that makes a Move look like the Force in
[force-link](../force-link). The Live III side is force-link's controller script and add-in, pointed at the Move's
address instead of a Force's. No second MPC script is needed.

```
Move: overtake module                         Live III (force-link "link" setup)
  ui.js + surface.mjs  <->  dsp.so  ==Wi-Fi TCP 6770==  forcespoof add-in ("Force Link" port)
                                                          -> ForceLink.lua (controller script)
```

This is a worked example of putting a different piece of hardware behind an existing script: translate its events into
the protocol the script already speaks. For a Move over a USB cable with its own MPC script, see the community
projects in the [main README](../../README.md#community-scripts).

## Status
Experimental (version 0.0.1). Tested on one Live III and one Move on 2026-10-28: clip matrix, NOTE, STEP SEQ and
Q-links worked from the Move. The plan for that setup names MPC 3.10.0.49. Not packaged for the Schwung module
catalog, and not retested on later firmware. Details and pitfalls: [FINDINGS.md](FINDINGS.md).

**No authentication:** while the module is running, `dsp.so` accepts a TCP connection on port 6770 from anything that
can reach the Move. Use it only on a network you trust.

## Layout
| Live III function | Move |
|---|---|
| Clip matrix, NOTE | 32 pads: a 4-row window on the Force's 8 rows, Mute flips halves |
| STEP SEQ | 16 step buttons are the steps; pads are pad select and 16 levels |
| Q-links | 8 encoders, names and values on the Move screen |
| Mode select | track buttons: MATRIX, NOTE, STEP SEQ, KNOBS |
| Transport and editing | Play, Rec, Capture (stop), Undo, Copy, Delete, Shift, arrows, Menu |

The button table is in [module/surface.mjs](module/surface.mjs).

## Build and install
You need Docker, a Schwung checkout (for `plugin_api_v1.h`) and SSH access to the Move.

```sh
SCHWUNG=/path/to/schwung tools/build.sh   # builds module/dsp.so
MOVE=move tools/deploy.sh                 # "move" is an SSH host name or alias
```

Then on the Live III, with force-link installed: put the Move's IP address in
`/data/mpc-addins/forcespoof/b.peer` and switch to the `link` setup (see
[force-link's link docs](../force-link/link/README.md)). Switching restarts MPC, which closes the open project.
Delete `b.peer` to go back to a Force.

After a redeploy, leave the module fully (Shift+Back) before launching it again: Back only suspends it, and picking it
again resumes the old code.

## Files
| Path | What |
|---|---|
| `module/ui.js` | module UI: forwards Move events, drains LED updates |
| `module/surface.mjs` | Move events to Force protocol and back |
| `module/qlinks.mjs` | Q-link page on the Move screen |
| `module/palette.mjs` | Move LED palette, generated from Schwung's `constants.mjs` (MIT, Charles Vestal) |
| `module/src/dsp.c` | TCP byte pipe on a worker thread, off the audio thread |
| `tools/surface_test.mjs`, `tools/ui_smoke.mjs` | offline tests (`node tools/surface_test.mjs`) |
| `tools/fakelive3.py` | stands in for the Live III, to test the Move alone |
