/* MoveLink: the Move as a control surface for the MPC Live III (Force Link protocol, see surface.mjs).
 * dsp.so is a TCP byte pipe: set_param("tx", hex) sends bytes to the Live III's script, get_param("rx") returns hex bytes
 * the script sent. surface.mjs translates both ways; qlinks.mjs draws the Q-link page. */

import { createSurface } from './surface.mjs';
import { draw, LAYOUTS } from './qlinks.mjs';

const BUILD = '__BUILD__';      // stamped by tools/deploy.sh
const LEDS_PER_FRAME = 16;     // single-packet LED messages per frame; docs/API.md: ~60 packets per frame overflow the MIDI buffer
// The Move's LED sysex parser takes ONE complete sysex per SPI frame (shadow_led_queue.c: a second one in the same frame is
// dropped), so a pad's 6-packet sysex is queued as one group and at most one group goes out per tick.
const RGB_PADS = true;         // light pads with the Move's own RGB LED sysex (6 packets each) instead of palette indices

function hex2(n) { return (n < 16 ? '0' : '') + n.toString(16); }

const st = { title: 'MOVELINK', page: 0, pages: 2, touched: -1,
             params: Array.from({ length: 8 }, (_, i) => ({ name: 'Q-LINK ' + (i + 1), value: 0, disp: '', bipolar: false })) };
let layout = 'C';
let touchHold = 0, peers = 0, ticks = 0;
let ledQueue = [], txBuf = [];

const surface = createSurface({
    toScript: b => { for (const x of b) txBuf.push(x); },
    led: (type, status, d1, d2) => ledQueue.push([[type, status, d1, d2]]),
    pad: RGB_PADS ? (note, r, g, b) => {
        // F0 00 21 1D 01 01 3B <sub> <note> r_lo r_hi g_lo g_hi b_lo b_hi F7
        // 7-bit channels only: with a high byte set (values > 127) a channel bleeds into its neighbour (device 2026-10-27)
        r >>= 1; g >>= 1; b >>= 1;
        for (const sub of [0x00, 0x10]) {        // both colour slots: which one shows depends on the firmware's own state
            ledQueue.push([[4, 0xF0, 0x00, 0x21], [4, 0x1D, 0x01, 0x01], [4, 0x3B, sub, note],
                           [4, r, 0, g], [4, 0, b, 0], [5, 0xF7, 0, 0]]);
        }
    } : undefined,
    qlink: (i, p) => {
        const q = st.params[i];
        if (p.name !== undefined) q.name = p.name;
        if (p.value !== undefined) q.disp = p.value;
        if (p.bar !== undefined && p.bar >= 0) q.value = Math.min(127, p.bar);
        if (p.bipolar !== undefined) q.bipolar = p.bipolar;
    },
});

const g = {
    text: (x, y, s, c) => print(x, y, s, c),
    fill: (x, y, w, h, c) => fill_rect(x, y, w, h, c),
    rect: (x, y, w, h, c) => draw_rect(x, y, w, h, c),
    pixel: (x, y, c) => set_pixel(x, y, c),
    width: s => text_width(s),
};

globalThis.init = function () {
    ledQueue = []; txBuf = [];
    // Move's firmware repaints its own pad / step RGB through cable-0 sysex, which passes through by default and overwrites ours;
    // this strips it while we are in the foreground (the host clears the flag when the module exits), see docs/CORUN.md
    if (typeof shadow_set_overtake_suppress_sysex === 'function') shadow_set_overtake_suppress_sysex(1);
    surface.repaint();
};

globalThis.onResume = function () {
    if (typeof shadow_set_overtake_suppress_sysex === 'function') shadow_set_overtake_suppress_sysex(1);
    surface.repaint();
};

globalThis.onMidiMessageInternal = function (data) {
    if (data.length < 3) return;
    const s = data[0] & 0xF0, a = data[1], b = data[2];
    if (s === 0xB0 && a === 14) {                            /* jog turn: the Force's KNOBS button toggles Q-links 1-8 / 9-16 */
        st.page = (st.page + 1) % st.pages;
        surface.fromMove([0xB0, 40, 127]); surface.fromMove([0xB0, 40, 0]);
        return;
    }
    if (s === 0xB0 && a === 3) { if (b > 0) layout = LAYOUTS[(LAYOUTS.indexOf(layout) + 1) % LAYOUTS.length]; return; }
    if (s === 0xB0 && a >= 71 && a <= 78) { st.touched = a - 71; touchHold = 200; }
    else if (s === 0x90 && a < 8) { if (b > 0) { st.touched = a; touchHold = 1e9; } else touchHold = 200; }
    surface.fromMove(data);
};

globalThis.tick = function () {
    ticks++;
    const rx = host_module_get_param('rx');
    if (rx) {
        const bytes = [];
        for (let i = 0; i + 2 <= rx.length; i += 2) bytes.push(parseInt(rx.substr(i, 2), 16));
        surface.fromScript(bytes);
    }
    surface.tick(Date.now());
    if (txBuf.length) {
        let h = '';
        for (const x of txBuf) h += hex2(x);
        txBuf = [];
        host_module_set_param('tx', h);
    }
    let singles = 0, sysex = 0;
    while (ledQueue.length) {
        const grp = ledQueue[0];
        if (grp.length > 1) { if (sysex) break; sysex = 1; }      // second sysex group waits for the next frame
        else if (singles++ >= LEDS_PER_FRAME) break;
        ledQueue.shift();
        for (const pk of grp) move_midi_internal_send(pk);
    }
    if (ticks % 86 === 0) peers = parseInt(host_module_get_param('peers') || '0');
    if (touchHold > 0 && --touchHold === 0) st.touched = -1;
    st.title = peers ? 'LINKED' : 'NO LIVE III';

    clear_screen();
    draw(g, st, layout);
    if (ticks < 700) { fill_rect(0, 56, 128, 8, 1); print(2, 57, 'MOVELINK ' + BUILD, 0); }   // which build is running (stamped by tools/deploy.sh)   // which build is running
};

globalThis.onUnload = function () {};
