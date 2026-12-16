# Akai's MPC SDK and this repo

In December 2026 Akai published the **MPC SDK** ([inmusic-software/mpc-sdk](https://github.com/inmusic-software/mpc-sdk), MIT).
SDK 1.0 describes MPC 3.11. It documents officially much of what this repo found by testing: the controller-script
`.ini` and Lua interface, the MIDI of every MPC and Force control surface, and the protocol behind the Ableton Live Control
screens.

It is pinned here as a git submodule, `reference/mpc-sdk`, at commit `980ef41` (2026-12-15), so links and claims below
refer to a fixed version. Update the pin on purpose (`git -C reference/mpc-sdk pull` then commit) and re-check this page when you do.

```sh
git submodule update --init reference/mpc-sdk
```

## Who is authoritative for what

| Topic | Read first | What this repo adds |
| --- | --- | --- |
| `.ini` keys, port matching, script locations | Akai: [ini-file-reference](https://github.com/inmusic-software/mpc-sdk/blob/980ef41d3d19547b367a73c7c39dd8f3e40522c0/features/code/midi-controller-scripts/docs/ini-file-reference.md), [script-locations](https://github.com/inmusic-software/mpc-sdk/blob/980ef41d3d19547b367a73c7c39dd8f3e40522c0/features/code/midi-controller-scripts/docs/script-locations.md) | Silent-failure cases seen on devices (COMMUNITY C5, C9); the ALSA port name to match |
| Callbacks, `OnLoad`/`OnUnload`, threading | Akai: [script-lifecycle](https://github.com/inmusic-software/mpc-sdk/blob/980ef41d3d19547b367a73c7c39dd8f3e40522c0/features/code/midi-controller-scripts/docs/script-lifecycle.md) | The ~2.9 ms cost of a native call (COMMUNITY C12) |
| Lua version and libraries | Akai: [lua-environment](https://github.com/inmusic-software/mpc-sdk/blob/980ef41d3d19547b367a73c7c39dd8f3e40522c0/features/code/midi-controller-scripts/docs/lua-environment.md) | `package.loadlib` loads native code (FINDINGS 35). Akai does not document it: treat it as unsupported |
| Every object, function and property | Akai: [api-reference](https://github.com/inmusic-software/mpc-sdk/blob/980ef41d3d19547b367a73c7c39dd8f3e40522c0/features/code/midi-controller-scripts/docs/api-reference.md), with argument types and MPC's own descriptions | [api-reference.md](api-reference.md): what we saw work or fail on a device |
| What a script cannot do | This repo: [limitations.md](limitations.md) | Akai lists what exists, not what is broken |
| Guide and example | Akai: [controller-scripting-guide](https://github.com/inmusic-software/mpc-sdk/blob/980ef41d3d19547b367a73c7c39dd8f3e40522c0/features/code/midi-controller-scripts/docs/controller-scripting-guide.md), `examples/my-controller`, and a static checker `check_controller_script.py` | Full controllers under `examples/` |
| MIDI of MPC/Force surfaces (Controller Mode) | Akai: [controller-mode-midi](https://github.com/inmusic-software/mpc-sdk/tree/980ef41d3d19547b367a73c7c39dd8f3e40522c0/features/protocols/controller-mode-midi), per-model JSON in `data/` | force-link's decoding of the Force surface, from USB captures |
| Ableton Live Control mode | Akai: [ableton-live-control](https://github.com/inmusic-software/mpc-sdk/tree/980ef41d3d19547b367a73c7c39dd8f3e40522c0/features/protocols/ableton-live-control) | none yet |
| Which control feature fits a job | Akai: [choosing-a-control-feature](https://github.com/inmusic-software/mpc-sdk/blob/980ef41d3d19547b367a73c7c39dd8f3e40522c0/docs/choosing-a-control-feature.md) | |

## What changes with MPC 3.11 (from Akai's SDK; not yet re-checked by this repo)

- **No checksum needed on standalone.** Switch on Preferences > Enhancements > **Enable Enhancements** and
  **Unverified Controller Scripts**, and leave `checksum=` out of the `.ini`. Desktop MPC has never checked it (3.10.0 and later).
  The signed route of 3.10 still applies to 3.10 firmware.
- **Reload without a restart:** on standalone, turn Unverified Controller Scripts off and on again; on desktop, Tools > Reload
  Controller Scripts.
- **The interface is still `scriptVersion=1.0`** in 3.11, the same one introduced in 3.10.0.
- **`mpc.filesystem`** (`Read`, `Write`, `Delete`, `FileSizeMB`) is in Akai's reference. Note: `Read` drops whitespace bytes. Our dump listed the
  table with no members; whether it works from a user script is not yet tested here. Until it is, [limitations.md](limitations.md)'s
  "no files from Lua" stands for the standard `io` library only.
- **`mpc.exporter`** exports a clip, sequence or song to audio. In 3.11 the settings are ignored: 16-bit, 44.1 kHz, no tail.

## Corrections to check against our notes

| Our note | Akai says | Status |
| --- | --- | --- |
| "Scripts are read from internal storage only, once at startup" (capabilities) | Reload by toggling the enhancement (3.11) or the Tools menu (desktop) | Startup-only is still true on 3.10 standalone |
| `qlinks[i].SetPosition` doesn't reach the parameter (COMMUNITY C3) | "Set the Q-Link to the given knob position" | Akai describes the intent. Our device result on 3.10.1.8 stands until re-tested on 3.11 |
| `mpc.filesystem` has no members (api-reference) | Four functions | To test (above) |
| `.ini` loader: `scriptVersion` must be `1.0` | Same, with full parser rules | Agrees |
| Virtual pad numbers 1-64 (capabilities, api-reference) | 1-128 across all eight banks; MPC's built-in help says 1-64 | Docs changed to Akai's range; not re-tested |
| `AddInfiniteCCToQLink` argument order unknown (COMMUNITY) | `(channel, cc, qlinkIndex)`, zero-based Q-Link | Answered |
| SysEx bytes 0x0A, 0x0D, 0x27, 0x5C break `HandleMIDISysex` (FINDINGS 36) | Same: sysex is handed over as a single-quoted Lua string | Agrees |

## Checking a script with Akai's checker

```sh
python3 reference/mpc-sdk/features/code/midi-controller-scripts/skills/write-mpc-controller-script/check_controller_script.py --strict path/to/myController.ini
```

It is a static check of the `.ini` + `.lua` pair. It checks names against Akai's API reference, and checks globals, unbalanced `Add*`/`Remove*` mappings and `:` versus `.` calls.
Run on force-link and the Launchpad Pro MK3 script (2026-12-16, offline) it raised mostly style warnings (globals, `checksum` set,
upper-case base name). Both scripts then read clip properties from `mpc.clipMatrix.clipProperties`, which the checker flags as missing
from Akai's reference; Akai documents them at `<deviceName>.clipMatrixAperture.clipProperties[column][row]`, and force-link
v0.2.0 reads them there. Treat a "not in the API reference" warning as a gap to check, not a proven error.

force-link v0.2.0 adds `link/script/check.sh`: Akai's checker, its own offline tests, and a trace of every API call the tests
reach compared with Akai's API reference (`tools/akai_api_index.py`, `tools/api_trace.lua`, `tools/api_check.py`). The same
tools can be pointed at another script that has a mock test.
