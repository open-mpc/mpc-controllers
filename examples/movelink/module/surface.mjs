/* Move <-> "Force Link" protocol translation: the Move plays flsurf's role towards ForceLink.lua on the Live III.
 * Pure logic (no host calls) so it runs offline in tools/surface_test.mjs; ui.js wires it to the hardware.
 *
 * Towards the script (what flsurf sends up): pads = ch10 notes 54 + row*8 + col (row 0 = top of the Force's 8x8 grid),
 * buttons = ch1 notes, Q-link knobs = CC 0x10-0x17 steps of +-1, knob touch = notes 0x53 + k.
 * From the script: Akai pad-colour sysex F0 47 7F 40 65 00 04 idx r g b F7 (7-bit), button LEDs as CC <force button> <value>,
 * text commands F0 7D 46 <text> F7 (qlink, notemap, audition, ...), see force-link/flcmd.h and flsurf.c in ../force-link.
 * The Move shows 4 of the Force's 8 pad rows at a time: `half` 0 = rows 0-3 (top), 1 = rows 4-7 (bottom, the NOTE layout's
 * playing area); the Mute button flips it. */
import { nearest } from './palette.mjs';

const MOVE_PAD0 = 68, MOVE_STEP0 = 16;
const MUTE = 88;

/* Move button CC -> Force button note (both directions are derived from this table) */
const BTN = { 85: 0x52 /* play */, 86: 0x49 /* rec */, 52: 0x51 /* capture -> stop */, 49: 0x31 /* shift */,
              55: 0x70 /* up */, 54: 0x71 /* down */, 62: 0x72 /* left */, 63: 0x73 /* right */,
              43: 0x03 /* matrix */, 42: 0x04 /* note */, 41: 0x75 /* step seq */, 40: 0x01 /* knobs */,
              56: 0x43 /* undo */, 119: 0x26 /* delete */, 60: 0x7a /* copy */, 50: 0x02 /* menu */ };
const BTN_REV = {};
for (const k in BTN) BTN_REV[BTN[k]] = +k;

/* Move step buttons: 1-8 = Force track select (CC 0x60..), 9-16 = row launch (CC 0x38..) */
const STEP_FORCE = i => (i < 8 ? 0x60 + i : 0x38 + i - 8);
const FORCE_STEP = cc => (cc >= 0x60 && cc < 0x68 ? cc - 0x60 : cc >= 0x38 && cc < 0x40 ? cc - 0x38 + 8 : -1);

const ledVal = v => (v <= 0 ? 0 : v === 1 ? 118 : 120);      // Force LED value -> Move palette (off / dim / white)

export function createSurface(host) {
    const s = {
        half: 0,                                // visible Force pad rows: 0 = rows 0-3 (top), 1 = rows 4-7; per mode in halves
        halves: { matrix: 0, note: 1, step: 1 },
        padRGB: new Array(64).fill(0),          // last colour per Force pad (r<<16|g<<8|b, 8-bit), to repaint on a half change
        padOut: new Array(32).fill(-1),         // palette index last sent per Move pad
        mode: 'matrix',                         // last Force mode button pressed: matrix | note | step
        stepPage: 0,                            // step mode: Move steps 1-16 = Force steps 0-15 (page 0) or 16-31 (page 1)
        stepOut: new Array(16).fill(-1),
        stepBtn: new Array(16).fill(0),         // last button-LED value per Move step (track select / row launch LEDs)
        layout: 0, keyBase: 36, scaleIv: [],    // notemap: 0 off, 1 grid, 2 keys, 3 scale
        qlinks: [],
        auds: [],                               // pending auditions {note, vel, on, at, pad}; each has its own note-off
        held: new Set(),                        // Move pad notes currently down
        lastPad: { note: -1, at: -1e9 },        // the most recent pad press (the script's audition answers a pad tap)
        sx: null, run: [],                      // down-stream parser state
    };
    let now = 0;

    const sendUp = (...b) => host.toScript(b);

    /* ---- pads ---- */
    // In step mode the 4 pad rows are always the bottom half (pad select + levels) and the 16 step buttons are the steps.
    const half = () => (s.mode === 'step' ? 1 : s.half);
    function moveNoteFor(idx) {                 // Force pad index -> Move pad note, or -1 when its row is not shown
        const row = idx >> 3, col = idx & 7;
        if ((row >> 2) !== half()) return -1;
        return MOVE_PAD0 + (3 - (row & 3)) * 8 + col;
    }
    function paintStep(idx) {                   // step mode: Force step pad idx 0-31 -> a Move step button LED
        if (s.mode !== 'step' || idx > 31 || (idx >> 4) !== s.stepPage) return;
        const i = idx & 15, c = s.padRGB[idx];
        if (s.stepOut[i] === c) return;
        s.stepOut[i] = c;
        // palette note LED (like the buttons): reliable, coalesced per note by the host, no sysex-per-frame limit.
        // The script's colours are meant for the Force's bright pads: an empty step is ~5% of the pad colour, a set step is dim at
        // low velocity. On the Move's step LEDs those are nearly black, so: empty -> faint grey, set -> same hue at 40-100%.
        const r = c >> 16, g = (c >> 8) & 255, b = c & 255, m = Math.max(r, g, b);
        let idxCol;
        if (m === 0) idxCol = 0;
        else if (m < 30) idxCol = 119;                              // empty step: dark grey so the grid shows
        else { const k = (100 + 155 * m / 255) / m; idxCol = nearest(Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k)); }
        host.led(0x09, 0x90, MOVE_STEP0 + i, idxCol);
    }
    function repaintSteps() {
        s.stepOut.fill(-1);
        for (let i = 0; i < 16; i++) {
            if (s.mode === 'step') paintStep(s.stepPage * 16 + i);
            else host.led(0x09, 0x90, MOVE_STEP0 + i, ledVal(s.stepBtn[i]));    // back to track select / row launch LEDs
        }
    }
    function paintPad(idx) {
        paintStep(idx);
        const n = moveNoteFor(idx);
        if (n < 0) return;
        const c = s.padRGB[idx], k = n - MOVE_PAD0;
        if (host.pad) {                          // true RGB (the Move's own LED sysex), no palette
            if (s.padOut[k] === c) return;
            s.padOut[k] = c;
            host.pad(n, c >> 16, (c >> 8) & 255, c & 255);
            return;
        }
        const p = nearest(c >> 16, (c >> 8) & 255, c & 255);
        if (s.padOut[k] === p) return;
        s.padOut[k] = p;
        host.led(0x09, 0x90, n, p);
    }
    function repaintAll() {
        s.padOut.fill(-1);
        repaintSteps();
        for (let i = 0; i < 64; i++) paintPad(i);
    }

    function sceneNote(i) {                     // port of flsurf's scale_note / key layouts, i = pad index (row 0 top)
        const fb = 7 - (i >> 3), col = i & 7;
        if (s.layout === 1) return 36 + fb * 8 + col;
        if (s.layout === 2) return s.keyBase + col + 5 * fb;
        const deg = col + 3 * fb, n = s.scaleIv.length, o = Math.floor(deg / n);
        return s.keyBase + 12 * o + s.scaleIv[deg % n];
    }
    function padEvent(status, moveNote, vel) {
        if (status === 0x99) { s.held.add(moveNote); s.lastPad = { note: moveNote, at: now }; }
        else if (status === 0x89) {
            s.held.delete(moveNote);
            for (const a of s.auds) if (a.pad === moveNote && a.on) a.at = Math.min(a.at, Math.max(now, a.start + 40));   // audition ends with the pad
        }
        const idxInMove = moveNote - MOVE_PAD0, col = idxInMove & 7, rowFromBottom = idxInMove >> 3;
        const row = half() * 4 + (3 - rowFromBottom), i = row * 8 + col;
        const d0 = 54 + i;
        if (!s.layout) { sendUp(status, d0, vel); return; }
        if (status !== 0xA9) sendUp((status & 0xF0) | 0x0F, d0, vel);      // the script's copy: channel 16, the pad's number
        sendUp(status, Math.max(0, Math.min(127, sceneNote(i))), vel);
    }

    /* ---- from the Move hardware ---- */
    s.fromMove = function (m) {
        const st = m[0] & 0xF0, a = m[1], b = m[2];
        if ((st === 0x90 || st === 0x80 || st === 0xA0) && a >= MOVE_PAD0 && a < MOVE_PAD0 + 32) {
            padEvent(st === 0xA0 ? 0xA9 : st === 0x90 && b ? 0x99 : 0x89, a, b);
        } else if ((st === 0x90 || st === 0x80) && a >= MOVE_STEP0 && a < MOVE_STEP0 + 16) {
            if (s.mode === 'step') {            // a step button taps that step's pad (Force rows 0-3)
                const pad = 54 + s.stepPage * 16 + (a - MOVE_STEP0);
                if (st === 0x90 && b) sendUp(0x99, pad, b); else sendUp(0x89, pad, 0);
            } else if (st === 0x90 && b) sendUp(0x90, STEP_FORCE(a - MOVE_STEP0), 0x7f);
            else sendUp(0x80, STEP_FORCE(a - MOVE_STEP0), 0);
        } else if ((st === 0x90 || st === 0x80) && a < 8) {              // knob touch
            sendUp(0x90, 0x53 + a, st === 0x90 ? b : 0);
        } else if (st === 0xB0 && a >= 71 && a <= 78) {                 // knob turn: relative, capped at one step like flsurf
            if (b >= 1 && b <= 63) sendUp(0xB0, 0x10 + a - 71, 1);
            else if (b >= 65) sendUp(0xB0, 0x10 + a - 71, 127);
        } else if (st === 0xB0 && a === MUTE) {
            if (b > 0) {
                if (s.mode === 'step') s.stepPage ^= 1;                  // step mode: bar A / bar B
                else s.half = s.halves[s.mode] ^= 1;
                repaintAll();
            }
        } else if (st === 0xB0 && s.mode === 'step' && (a === 63 || a === 62)) {
            // step mode: RIGHT / LEFT walk through the bars; past bar B / before bar A the script's own bar pair moves
            if (b > 0) {
                if (a === 63) { if (s.stepPage === 0) s.stepPage = 1; else { s.stepPage = 0; sendUp(0x90, 0x73, 0x7f); sendUp(0x80, 0x73, 0); } }
                else if (s.stepPage === 1) s.stepPage = 0;
                else { s.stepPage = 1; sendUp(0x90, 0x72, 0x7f); sendUp(0x80, 0x72, 0); }
                repaintAll();
            }
        } else if (st === 0xB0 && BTN[a] !== undefined) {
            if (b > 0) {
                const m = BTN[a] === 0x03 ? 'matrix' : BTN[a] === 0x04 ? 'note' : BTN[a] === 0x75 ? 'step' : null;
                if (m && m !== s.mode) { s.mode = m; s.half = s.halves[m]; repaintAll(); }
                sendUp(0x90, BTN[a], 0x7f);
            } else sendUp(0x80, BTN[a], 0);
        }
    };

    /* ---- from the script ---- */
    function text(line) {
        const sp = line.indexOf(' '), cmd = sp < 0 ? line : line.slice(0, sp), rest = sp < 0 ? '' : line.slice(sp + 1);
        if (cmd === 'qlink' || cmd === 'qname' || cmd === 'qval') {
            // qlink <n> <name>|<value>|<bar>; qname <n> <name>|<bar>|<bipolar>; qval <n> <value>|<bar>|<bipolar>
            const m = rest.match(/^(\d+) (.*)$/);
            if (!m) return;
            const f = m[2].split('|'), i = +m[1] - 1;
            if (i < 0 || i > 7) return;
            if (cmd === 'qlink') host.qlink(i, { name: f[0] || '', value: f[1] || '', bar: f.length > 2 ? +f[2] : -1 });
            else host.qlink(i, { [cmd === 'qname' ? 'name' : 'value']: f[0] || '', bar: f.length > 1 ? +f[1] : -1, bipolar: +f[2] === 1 });
        } else if (cmd === 'notemap') {
            const w = rest.split(' ');
            if (w[0] === 'scale') {
                const mask = +w[2];
                s.scaleIv = [];
                for (let k = 0; k < 12; k++) if (mask & (1 << k)) s.scaleIv.push(k);
                if (s.scaleIv.length) { s.layout = 3; s.keyBase = +w[1]; }
            } else if (w[0] === 'keys') { s.layout = 2; if (w[1] !== undefined) s.keyBase = +w[1]; }
            else s.layout = w[0] === 'on' ? 1 : 0;
        } else if (cmd === 'audition') {
            const w = rest.split(' '), n = +w[0], v = Math.max(1, Math.min(127, +w[1] || 1));
            if (n >= 0 && n < 128) {
                for (const a of s.auds) if (a.note === n && a.on) { sendUp(0x89, n, 0); a.done = true; }   // same note again: release the old one first
                s.auds = s.auds.filter(a => !a.done);
                const lp = s.lastPad, pad = now - lp.at < 400 ? lp.note : -1;     // the pad tap this audition belongs to
                s.auds.push({ note: n, vel: v, on: false, at: 0, start: 0, pad, held: pad >= 0 && s.held.has(pad) });
            }
        } else if (cmd === 'pad') {
            const w = rest.split(' ').map(Number);
            if (w[0] >= 0 && w[0] < 64) { s.padRGB[w[0]] = (w[1] * 2 << 16) | (w[2] * 2 << 8) | (w[3] * 2); paintPad(w[0]); }
        } else if (cmd === 'btn') {
            const w = rest.split(' ').map(Number);
            buttonLed(w[0], w[1]);
        }
    }
    function buttonLed(cc, v) {
        const step = FORCE_STEP(cc);
        if (step >= 0) {
            s.stepBtn[step] = v;
            if (s.mode !== 'step') host.led(0x09, 0x90, MOVE_STEP0 + step, ledVal(v));   // in step mode the steps own these LEDs
            return;
        }
        const mv = BTN_REV[cc];
        if (mv !== undefined) host.led(0x0b, 0xB0, mv, ledVal(v));
    }
    function message(m) {
        if (m[0] === 0xF0) {
            if (m.length === 12 && m[1] === 0x47 && m[3] === 0x40 && m[4] === 0x65 && m[5] === 0 && m[6] === 4) {
                const idx = m[7];
                if (idx < 64) { s.padRGB[idx] = ((m[8] * 2) << 16) | ((m[9] * 2) << 8) | (m[10] * 2); paintPad(idx); }
            } else if (m.length >= 5 && m[1] === 0x7D && m[2] === 0x46) {
                text(String.fromCharCode.apply(null, m.slice(3, m.length - 1)));
            }
        } else if (m.length === 3 && (m[0] & 0xF0) === 0xB0) {
            buttonLed(m[1], m[2]);
        }
    }
    s.fromScript = function (bytes) {                 // a chunk of the raw byte stream, split like flsurf's down_feed
        for (const c of bytes) {
            if (c === 0xF0) s.sx = [c];
            else if (s.sx) { s.sx.push(c); if (c === 0xF7) { message(s.sx); s.sx = null; } }
            else if (c & 0x80) s.run = [c];
            else if (s.run.length) {
                s.run.push(c);
                const need = (s.run[0] & 0xF0) === 0xC0 || (s.run[0] & 0xF0) === 0xD0 ? 2 : 3;
                if (s.run.length === need) { message(s.run); s.run = [s.run[0]]; }   // keep running status
            }
        }
    };

    /* called once per UI tick with a millisecond clock: audition note-off after 250 ms */
    s.tick = function (ms) {
        now = ms;
        for (const a of s.auds) {
            if (!a.on) {
                sendUp(0x99, a.note, a.vel); a.on = true; a.start = now;
                a.at = a.pad < 0 ? now + 250 : a.held ? now + 2000 : now + 60;    // bound: follows the pad (already up: a short blip)
            } else if (now >= a.at) { sendUp(0x89, a.note, 0); a.done = true; }
        }
        if (s.auds.some(a => a.done)) s.auds = s.auds.filter(a => !a.done);
    };
    s.repaint = repaintAll;
    return s;
}
