# movelink findings (verified on device unless marked docs)

## 2026-10-27 Move reachability and sockets
- Move: Linux 5.15.92-rt57 aarch64, 4 cores, 1.8 GB RAM, BusyBox userland (no `timeout`, `head -N` unsupported),
  python3 and nc present. Login is `ableton` (uid 1000), not root. Wi-Fi is DHCP: the address changes, resolve
  `move.local` (keep the current IP in git-ignored `local/`, and the ssh alias `move`).
- Unprivileged `ableton` process can bind 0.0.0.0 and accept a LAN TCP connection (python3 test on port 7799, hit from
  the dev box). `display-server` already listens on 7681 and schwung-manager on 7700 the same way. No firewall rules
  readable without root, but none got in the way. => milestone 1 question "can a module listen on TCP" is answered yes
  for a process; still to prove from inside a loaded dsp.so worker thread.
- Installed Schwung overtake modules on the test unit: kit-builder, mono, rnbo-runner.

## From docs (not device-tested)
- Pad/step LEDs are note messages, button LEDs CC, colour = 0-127 palette index (src/shared/constants.mjs); max ~60
  LED msgs per frame, queue them. Knob touch = notes 0-9 (filtered unless raw_midi). Note 8 = volume touch.
- Overtake dsp.so is loaded by the shim as `overtake_dsp`; worker threads/fork are done by other modules
  (schwung-webstream). Demote worker threads to SCHED_OTHER and never pin to core 3 (REALTIME_SAFETY.md).

## 2026-10-27 Spike result (module/ + tools/client.py), device-verified
- `module/dsp.so` (v2 API, worker thread demoted to SCHED_OTHER on cores 0-2) listens on TCP 7790 from inside the loaded
  overtake module; `ui.js` forwards `onMidiMessageInternal` via `set_param("tx")` and drains `get_param("rx")` in `tick`.
- Move -> peer, seen live: pad note-on with velocity (e.g. `90 5c 40`) and note-off (`80 ..`) for notes 68-99;
  knobs CC 71-78 relative (mostly 1-3 per detent step); knob touch notes 0-7 (`90 03 7f` / `90 03 00`).
- Peer -> Move: `90 <note> <colour>` for notes 68-99 changed the pad colours (user confirmed rotating colours).
- Not yet checked: step buttons (16-31) and the CC buttons, latency, LED rate under load.
- Build: `tools/build.sh` (`tools/Dockerfile` has the aarch64 cross gcc). Install: tar over ssh to
  `/data/UserData/schwung/modules/overtake/movelink` (staged as `.new`, then mv). Launch from the Move's menu.

## 2026-10-27 Force Link surface, device-verified with tools/fakelive3.py (stands in for the Live III)
- Live III side needs no new code: forcespoof's B mode (`b.conf` = peer IP) opens the ALSA port "Force Link" and dials TCP 6770,
  the port flsurf serves. The Move's dsp.so now listens on 6770 as a raw byte pipe; `module/surface.mjs` does flsurf's job
  (Move events -> Force-protocol bytes; script sysex / LED CC / `F0 7D 46` text -> Move LEDs and the Q-link page).
  Offline test: `node tools/surface_test.mjs`.
- Verified on the Move (fake Live III): pads, steps, buttons, knob turn (+-1), knob touch all arrive as the Force bytes the
  script expects; layout C shows qname/qval; Play/Rec/mode buttons light; Mute flips the visible half (Force rows 0-3 / 4-7).
- Pad colours: the palette-index route (nearest of constants.mjs' table) was visibly wrong (cyan showed green, purple pink).
  True RGB works via the Move's own LED sysex sent through move_midi_internal_send as USB-MIDI packets:
  `[4,F0,00,21] [4,1D,01,01] [4,3B,10,note] [4,r,0,g] [4,0,b,0] [5,F7,0,0]` (7-bit channels; r_lo/r_hi etc., hi byte kept 0).
  Colours then match. One pad level (red 95/127) renders orangish whether streamed fast or slow: an LED response quirk, ignored.
- Qlink messages the script really sends: `qname <n> <name>|<bar>|<bipolar>` and `qval <n> <value>|<bar>|<bipolar>` (bar range assumed 0-127).
- Not tried yet: the real Live III (needs `b.conf` + MPC restart, closes the open project); button LED value meanings
  (Force 0-3 mapped to off / grey / white); STEP SEQ / NOTE modes with real data.

## 2026-10-28 Real Live III link, device-verified (matrix, NOTE, STEP SEQ, Q-links all work from the Move)
How the link is set up (Live III side is unchanged): `b.conf` on the Live III = the Move's IP, then restart `acvs`. The shim dials TCP 6770.
DONE 2026-10-28: `/data/mpc-addins/forcespoof/b.peer` (the Move's IP) overrides the Force's address in `link.sh link`, so reboots keep the
Move link (in force-link `link/live3/link.sh`); delete `b.peer` to go back to the Force.
Only one peer at a time. The Move's address is DHCP: if it changes, rewrite `b.peer` (a DHCP reservation for the Move avoids that).
(Before that: every Live III reboot (boot stick -> `link.sh link`) rewrites `b.conf` to the Force's address**: after a reboot nothing reaches the Move until
`b.conf` is set again (done by hand so far; since solved by the `b.peer` override above). Backup of the Force value: `b.conf.before-move`.

Things that cost hours, in the order to check them next time:
1. Is the Live III actually dialling the Move? `ssh move netstat -tn | grep 6770`; Live III `grep 'B:' /tmp/forcespoof.log`.
2. **stepsnap crash guard** (`/data/mpc-addins/forcespoof/stepsnap.guard`, counts MPC starts that did not live 30 s; at 2 the patch is off):
   with it off the script creates steps but never reads them back, so no step ever lights (log: `events: clip N ... histogram` empty).
   Delete the file + restart MPC once, and do not restart MPC again within 30 s. The guard clears itself after a 30 s run.
3. The Move's LED sysex parser takes ONE complete sysex per SPI frame (shadow_led_queue.c): queue each pad's 6 packets as a group and send
   at most one group per tick. Raw queue = 256 packets, overflow is dropped silently.
4. Pad RGB sysex sub-command: `0x00` lit pads reliably; `0x10` did not (it had worked in the morning). Both are sent now.
   Palette note LEDs (`90 <note> <colour>`) always work, also on the step buttons (notes 16-31).
5. Suspended overtake modules (`suspend_keeps_js`) are RESUMED from old code when re-picked. Dev builds drop the flag; tools/deploy.sh stamps
   every build (shown for ~2 s on the screen).

Verified behaviour: MATRIX shows the Force's rows 0-3 (Mute flips to 4-7, per mode); NOTE uses the bottom rows with the script's notemap
(keys / scale / grid); STEP SEQ: the 16 step buttons = steps of one bar (RIGHT/LEFT walk bar A -> B -> the script's next pair), pads = pad select
(left 4x4) + 16 levels (right 4x4, level colour = step colour), step LEDs rescaled for the Move (empty = faint grey, set = hue at 40-100 %).
`audition <note> <vel>` from the script is bound to the pad tap that caused it and ends when the pad is released (min 40 ms; the fixed 250 ms
of flsurf made quick taps hang on a synth). Move -> Live III bytes were checked in /tmp/movelink.log (flag file
`/data/UserData/schwung/movelink.debug` enables the byte log in dsp.so; off by default).
Q-link values appear only after the script sends `qval` (turn a knob); names come with the page.

Open: Force STEP SEQ level sounds (script/MPC side, not the Move); Move
button LED value meanings (0-3 -> off/grey/white is a guess); packaging as a Schwung catalog module.

2026-10-28 later: `suspend_keeps_js` is back on (device-verified: Back suspends, re-picking resumes with pads / steps / Q-links repainted via onResume;
the Live III link stays up while suspended). After any deploy, exit MoveLink fully with Shift+Back, then launch (a resumed copy is the OLD code).
