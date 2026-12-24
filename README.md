# mpc-controllers

What an MPC **controller script** (the Lua layer, MPC 3.10 and 3.11) can and cannot do, found by testing on real hardware,
written down so you can build your own controller support without redoing the digging.

- **[docs/akai-sdk.md](docs/akai-sdk.md)**: Akai's official MPC SDK (pinned as `reference/mpc-sdk`): what it covers, what this repo adds, and what changes in MPC 3.11. **Read it first.**
- **[docs/capabilities.md](docs/capabilities.md)**: the API surface, by what you want to do.
- **[docs/limitations.md](docs/limitations.md)**: the hard walls, each with the evidence.
- **[docs/api-reference.md](docs/api-reference.md)**: every table, function and property a script can see on 3.10.1.8, with notes on what works.
- **[docs/recipes/](docs/recipes/)**: planned short how-tos (topics listed, not written yet).
- **[docs/findings/](docs/findings/)**: the raw dated research log (firmware 3.9.1 to 3.10.1.12).
- **[skill/](skill/)**: a Claude skill that points an AI agent at the docs above.
- **[examples/force-link](examples/force-link)**: a complete working controller (an Akai Force as a surface for an MPC Live III), as a git submodule.
- **[examples/mpc-launchpad-pro-mk3](examples/mpc-launchpad-pro-mk3)** (v1.5.0): a Novation Launchpad Pro MK3 as a state-aware clip grid + pads surface for an MPC (clip colours, track row, Q-Link pages), as a git submodule.
- **[examples/mpc-launchcontrolxl-mk3](examples/mpc-launchcontrolxl-mk3)** (v1.1.1): a Novation Launch Control XL 3 as a mixer + Q-Link surface driven through its DAW mode (two-way: MPC state painted onto encoder LEDs and OLED), as a git submodule.
- **[examples/mpc-launchpad-mini-mk3](examples/mpc-launchpad-mini-mk3)** (v1.0.0): a Novation Launchpad Mini MK3 as a clip/state grid, mixer and fader-menu surface, as a git submodule.
- **[examples/movelink](examples/movelink)** (experimental): an Ableton Move (Schwung overtake module) standing in for the Force in force-link, over Wi-Fi.
- **[Community scripts](#community-scripts)**: controller scripts other people have built from these notes.

## Why this exists
Update, December 2026: Akai now publishes an official SDK with an API reference and a scripting guide; see
[docs/akai-sdk.md](docs/akai-sdk.md). This repo stays useful for what the SDK does not say: what fails on a real device, and the workarounds.

Controller support on MPC was thinly documented. Akai shipped a handful of MPK mini scripts and no API reference, so
anyone who wants a Push, a Launchpad or a second Force to drive an MPC has to reverse-engineer what a script can reach.
We did that while building [force-link](examples/force-link) (a Force as an extra surface for a Live III), and kept
notes on every wall we hit. This repo publishes those notes so the next person can start from what works and what
doesn't, instead of rediscovering it. force-link is the worked example.

## What changed between 3.9, 3.10 and 3.11
All three have a Lua controller-script loader (3.9 and 3.10 found by reading the binaries, 3.10 checked on device; 3.11 from
Akai's SDK). 3.10 is where it becomes useful for state-aware surfaces; 3.11 drops the checksum. (FINDINGS 5, 8, 11)

| | 3.9.1 | 3.10 | 3.11 |
|---|---|---|---|
| Script loader | present, **no checksum** (unsigned scripts should load; untested on 3.9.1) | present, **signed**: `checksum = sha256(lua + salt)` | **unsigned scripts load** when the user switches on Enhancements > Unverified Controller Scripts; leave `checksum=` out |
| Reload without restarting MPC | no | no | switch Unverified Controller Scripts off and on |
| API | mapping only: `AddNoteToMpcPad/ForcePad`, `AddNoteToControl`, `AddInfiniteCCToQLink`, `SendMIDI*`, `timer`, `TapVirtual` | adds everything below | same interface as 3.10 (`scriptVersion=1.0`), now documented by Akai |
| Clip grid (`clipMatrixAperture`, clip colour/state) | no | yes | yes |
| Per-track mute / solo / rec arm properties | no (a button press can be mapped, but there's no state back) | yes | yes |
| Q-link names (`TargetName`, `ValueString`) | no, so no way to know what a knob controls | yes | yes |
| Sysex into the script (`HandleMIDISysex`) | no | yes | yes |
| Mode change, TUI feedback, `AddNoteToVirtualPad` | no | yes | yes |
| `mpc.force.*` (one control per Force button) | not seen | yes (3.10.1.8) | yes |
| Note editing on the selected clip | no | yes | yes |

In practice: on 3.9.1 a controller is an **input surface** (pads, buttons, knobs) with no clip colours or knob names.
On 3.10 and 3.11 it can be **state-aware**: a clip grid with live colours, mute/solo/arm rows, named Q-links. Even on 3.10
there are real limits (no state dump, no non-current-track editing from a script alone): see
[limitations](docs/limitations.md).

## Community scripts
Controller scripts built on this repo by other people. What we learned from them is in
[docs/findings/COMMUNITY.md](docs/findings/COMMUNITY.md), credited to each project.

| Controller | Script | Author | Tested on |
|---|---|---|---|
| Novation Launchpad Pro MK3 (v1.5.0) | [mpc-launchpad-pro-mk3](https://github.com/fuzboxz/mpc-launchpad-pro-mk3) ([submodule](examples/mpc-launchpad-pro-mk3)): 8x8 clip launcher with live clip states, scenes, mixer pages, Q-link page, MPC pads mode, tempo/swing pages | [@fuzboxz](https://github.com/fuzboxz) | Live III, MPC 3.10.1.8 |
| Novation Launch Control XL 3 (v1.1.1) | [mpc-launchcontrolxl-mk3](https://github.com/fuzboxz/mpc-launchcontrolxl-mk3) ([submodule](examples/mpc-launchcontrolxl-mk3)): faders/sends/pan mixer, encoders routed into the 16 Q-links (dot-form Twist driver), transport, OLED track map | [@fuzboxz](https://github.com/fuzboxz) | Live III, MPC 3.10.1.8, XL3 fw 1.1.11 |
| Novation Launchpad Mini MK3 (v1.0.0) | [mpc-launchpad-mini-mk3](https://github.com/fuzboxz/mpc-launchpad-mini-mk3) ([submodule](examples/mpc-launchpad-mini-mk3)): clip/state grid with live colours, scene column, mixer and fader-menu pages | [@fuzboxz](https://github.com/fuzboxz) | Live III, MPC 3.10.1.8 |
| Ableton Move (Schwung) | [mpc-control-script-move](https://github.com/ryanmgilmore/mpc-control-script-move) + [move-mpc-control](https://github.com/ryanmgilmore/move-mpc-control): pads, clip launcher, step sequencer, Q-links, over one USB cable | [@ryanmgilmore](https://github.com/ryanmgilmore) | Live II, MPC 3.10.1 |
| Korg nanoKONTROL (Mk1) | [KorgNanoKontrolMk1_4_AkaiForce](https://github.com/kagusta1/KorgNanoKontrolMk1_4_AkaiForce): volume, pan, mute, cue, transport, view switching | [@kagusta1](https://github.com/kagusta1) | Force, MPC 3.10.1.12 |
| Novation Launchkey MK4 61 | [mpc-launchkey-script](https://github.com/beraneck/mpc-launchkey-script): transport and LEDs, faders on track/submix/return/output banks with mutes, encoders following the keyboard's modes (Q-links, pan, sends), Drum pads as MPC pads with banks A-H, DAW pad modes (tracks, mute/solo, clip launch, scenes), screen | [@beraneck](https://github.com/beraneck) | Live II, MPC 3.11.0.12 |
| Any MIDI controller (generated per channel/CC/port) | [mpc-crossfader](https://github.com/leirrhea/mpc-crossfader) ([generator](https://leirrhea.github.io/mpc-crossfader/)): browser generator writes a `.lua` + `.ini` that maps a chosen MIDI channel/CC to the Project Crossfader (Crossfader 1, Side A/B) via `mpc.force.crossfader.Move(value / 127.0)`, for MPCs without a Touch Strip or Force crossfader | [@leirrhea](https://github.com/leirrhea) | MPC One+ (Gen 1), MPC 3.11.0.12 |
| Akai Force | [force-link](examples/force-link) (v0.2.0): a Force as an extra surface for a Live III (this repo's worked example) | this repo | Live III, MPC 3.10.0.49 / 3.10.1.8 / 3.10.1.12 / 3.11.0.12 |

### Listing a script in the catalog
The Open MPC catalog lists controller scripts for **MPC OS 3.11 and later only**, and the Plugin Manager installs them into `Devices/`. A listed script is
unsigned and readable: a `.ini` without a `checksum` line and the `.lua` it names, in one folder (3.11 runs it when UNVERIFIED CONTROLLER SCRIPTS is on).
The signed, minified builds some scripts ship for 3.10 are not listed. To add one: package it with `tools/package_controller.py` from
[open-mpc/mpc-vst-plugins](https://github.com/open-mpc/mpc-vst-plugins), attach the zip to a release of your own repo, test it on a real 3.11 device, and send the
`catalog/controllers.json` entry. The steps are in
[docs/ADDING_TO_THE_CATALOG.md](https://github.com/open-mpc/mpc-vst-plugins/blob/main/docs/ADDING_TO_THE_CATALOG.md) ("A controller script"). Nothing is listed
without its author's agreement.

Addins these build on: [MPC Clip Bridge](https://github.com/stampman3000-jpg/mpc-clip-bridge) by
[@stampman3000-jpg](https://github.com/stampman3000-jpg) (reads and edits clips from outside the script; used by
force-link's STEP SEQ, FINDINGS 41).

Built one? Open a PR adding a row (and, if you like, your repo as a submodule under `examples/`): the controller, a link, and the device and firmware you tested on.

## Scope
Verified on **MPC 3.10.0.49, 3.10.1.8 and 3.10.1.12** (Live III, Gen 2) unless a note says otherwise. MPC 3.11 keeps the same
script interface; what changes there comes from Akai's SDK ([docs/akai-sdk.md](docs/akai-sdk.md)) and has not been re-tested here. Each claim is tagged with the
build it was checked on; behaviour may change in later firmware. Some findings are about the Force (MPC 3.9.1) and
say so. Re-test before relying on anything here.

## Ground rules
Akai's software (binaries, the signing salt) is not included and must not be added. Akai's MIT-licensed SDK is referenced as a submodule, not copied. Findings describe behaviour and give offsets for people who
own the firmware; they do not redistribute code, and the script-signing salt is deliberately not published.
Use at your own risk: several routes need root and restart MPC (which closes the open project).

## Contributing
Corrections and new findings welcome: say the firmware build, the device, and how you checked.

Licence: documentation [CC-BY-4.0](LICENSE-docs); code and code samples [MIT](LICENSE). Submodules under `examples/` and `reference/` carry their own licences.
