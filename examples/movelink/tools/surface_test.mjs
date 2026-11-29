// Offline test of module/surface.mjs. usage: node tools/surface_test.mjs
import { createSurface } from '../module/surface.mjs';
import assert from 'assert';

function make() {
    const up = [], led = [], q = [];
    const s = createSurface({ toScript: b => up.push(b), led: (...a) => led.push(a), qlink: (...a) => q.push(a) });
    return { s, up, led, q };
}
const sx = (...b) => [0xF0, ...b, 0xF7];
const txt = str => sx(0x7D, 0x46, ...Buffer.from(str));

// pads: NOTE mode defaults to the bottom half: Move bottom-left pad (68) = Force row 7 col 0 = note 54 + 56
{ const { s, up } = make(); s.fromMove([0xB0, 42, 127]); up.length = 0;
  s.fromMove([0x90, 68, 100]); s.fromMove([0x80, 68, 0]); s.fromMove([0x90, 99, 64]);
  assert.deepStrictEqual(up, [[0x99, 110, 100], [0x89, 110, 0], [0x99, 54 + 4 * 8 + 7, 64]]);
  s.fromMove([0xB0, 88, 127]);                      // Mute flips to the top half
  up.length = 0; s.fromMove([0x90, 68, 90]);
  assert.deepStrictEqual(up, [[0x99, 54 + 24, 90]]);
  s.fromMove([0xB0, 43, 127]); up.length = 0; s.fromMove([0x90, 68, 90]);      // MATRIX: its own half, the top rows
  assert.deepStrictEqual(up, [[0x99, 54 + 24, 90]]); }

// buttons, steps, knobs, touch
{ const { s, up } = make();
  s.fromMove([0xB0, 85, 127]); s.fromMove([0xB0, 85, 0]);
  s.fromMove([0x90, 16, 100]); s.fromMove([0x90, 24, 100]); s.fromMove([0x80, 24, 0]);
  s.fromMove([0xB0, 73, 3]); s.fromMove([0xB0, 73, 125]); s.fromMove([0x90, 2, 127]); s.fromMove([0x90, 2, 0]);
  assert.deepStrictEqual(up, [[0x90, 0x52, 127], [0x80, 0x52, 0], [0x90, 0x60, 127], [0x90, 0x38, 127], [0x80, 0x38, 0],
                              [0xB0, 0x12, 1], [0xB0, 0x12, 127], [0x90, 0x55, 127], [0x90, 0x55, 0]]); }

// pad colour sysex lights the Move pad (visible half only), RGB 7-bit * 2
{ const { s, led } = make(); s.fromMove([0xB0, 42, 127]); led.length = 0;      // NOTE mode: bottom half
  s.fromScript(sx(0x47, 0x7F, 0x40, 0x65, 0x00, 0x04, 56, 127, 0, 0));      // row 7 col 0: bottom-left, red
  assert.deepStrictEqual(led, [[0x09, 0x90, 68, 127]]);
  s.fromScript(sx(0x47, 0x7F, 0x40, 0x65, 0x00, 0x04, 0, 0, 127, 0));       // row 0: hidden by half 1
  assert.strictEqual(led.length, 1);
  led.length = 0; s.fromMove([0xB0, 88, 127]);                               // flip to top: row 0 col 0 = Move top-left
  assert.ok(led.some(l => l[2] === 92 && l[3] === 126)); }

// button LEDs: CC from the script, split across chunks, with running status
{ const { s, led } = make();
  s.fromScript([0xB0, 0x52]); s.fromScript([3, 0x60, 1]);
  assert.deepStrictEqual(led, [[0x0b, 0xB0, 85, 120], [0x09, 0x90, 16, 118]]); }

// text commands: qlink, notemap (grid / keys / scale), audition
{ const { s, q, up } = make(); s.fromMove([0xB0, 42, 127]); up.length = 0;      // NOTE mode: bottom half
  s.fromScript(txt('qlink 3 Cutoff|1.2kHz|90')); s.fromScript(txt('qlink 8 Mix|50|-1'));
  assert.deepStrictEqual(q, [[2, { name: 'Cutoff', value: '1.2kHz', bar: 90 }], [7, { name: 'Mix', value: '50', bar: -1 }]]);
  q.length = 0; s.fromScript(txt('qname 1 Q-LINK 5|-1|0')); s.fromScript(txt('qval 2 -3.0 dB|64|1'));
  assert.deepStrictEqual(q, [[0, { name: 'Q-LINK 5', bar: -1, bipolar: false }], [1, { value: '-3.0 dB', bar: 64, bipolar: true }]]);
  s.fromScript(txt('notemap on')); s.fromMove([0x90, 68, 100]);
  assert.deepStrictEqual(up.pop(), [0x99, 36, 100]);
  s.fromScript(txt('notemap keys 48')); up.length = 0; s.fromMove([0x90, 69, 100]);
  assert.deepStrictEqual(up, [[0x9F, 54 + 57, 100], [0x99, 48 + 1, 100]]);
  s.fromScript(txt('notemap scale 48 2741')); up.length = 0; s.fromMove([0x90, 68, 100]);   // C major mask, bottom-left = root
  assert.deepStrictEqual(up, [[0x9F, 110, 100], [0x99, 48, 100]]);
  up.length = 0; s.fromMove([0x90, 76, 100]);                                                 // one row up: 3 scale steps
  assert.strictEqual(up[1][1], 53);
  s.fromMove([0x80, 76, 0]); s.fromMove([0x80, 68, 0]); s.tick(900); up.length = 0;                                     // release held pads: auditions are unbound
  s.fromScript(txt('audition 60 100')); s.tick(1000); s.tick(1100); s.tick(1300);
  assert.deepStrictEqual(up, [[0x99, 60, 100], [0x89, 60, 0]]);
  up.length = 0; s.fromScript(txt('audition 60 100')); s.tick(2000); s.fromScript(txt('audition 62 90')); s.tick(2100);   // overlapping auditions: no hung note
  s.tick(2300); s.tick(2400);
  assert.deepStrictEqual(up, [[0x99, 60, 100], [0x99, 62, 90], [0x89, 60, 0], [0x89, 62, 0]]); }
// step mode: step buttons are Force steps 0-31 (Mute = bar A/B), pads stay the bottom half, step LEDs follow the step pads
{ const { s, up, led } = make();
  s.fromMove([0xB0, 41, 127]); s.fromMove([0xB0, 41, 0]);                       // STEP SEQ button
  assert.deepStrictEqual(up.splice(0), [[0x90, 0x75, 127], [0x80, 0x75, 0]]);
  s.fromMove([0x90, 16, 90]); s.fromMove([0x80, 16, 0]); s.fromMove([0x90, 31, 90]);
  assert.deepStrictEqual(up.splice(0), [[0x99, 54, 90], [0x89, 54, 0], [0x99, 54 + 15, 90]]);
  s.fromMove([0xB0, 88, 127]);                                                 // Mute: bar B, pads unchanged
  s.fromMove([0x90, 16, 90]);
  assert.deepStrictEqual(up.splice(0), [[0x99, 54 + 16, 90]]);
  s.fromMove([0x90, 68, 100]);                                                 // bottom-left pad still Force row 7
  assert.deepStrictEqual(up.splice(0), [[0x99, 110, 100]]);
  led.length = 0; s.fromScript(sx(0x47, 0x7F, 0x40, 0x65, 0x00, 0x04, 16, 127, 0, 0)); // step 16 (bar B, first) lit red
  assert.deepStrictEqual(led, [[0x09, 0x90, 16, 127]]);
  led.length = 0; s.fromScript([0xB0, 0x60, 3]);                               // track-select LED: ignored while stepping
  assert.deepStrictEqual(led, []);
  s.fromMove([0xB0, 43, 127]);                                                 // back to MATRIX: step LEDs restored
  assert.ok(led.some(l => l[2] === 16 && l[3] === 120)); }
// step mode arrows: RIGHT = bar B, then the script's next bar pair (and back to bar A); LEFT walks back
{ const { s, up } = make(); s.fromMove([0xB0, 41, 127]); up.length = 0;
  s.fromMove([0xB0, 63, 127]); s.fromMove([0xB0, 63, 0]); assert.deepStrictEqual(up.splice(0), []);       // bar A -> bar B, local only
  s.fromMove([0xB0, 63, 127]); s.fromMove([0xB0, 63, 0]);                                                  // bar B -> next pair, bar A
  assert.deepStrictEqual(up.splice(0), [[0x90, 0x73, 127], [0x80, 0x73, 0]]);
  s.fromMove([0x90, 16, 90]); assert.deepStrictEqual(up.splice(0), [[0x99, 54, 90]]);                     // steps are bar A of the new pair
  s.fromMove([0xB0, 62, 127]); assert.deepStrictEqual(up.splice(0), [[0x90, 0x72, 127], [0x80, 0x72, 0]]);       // LEFT from bar A: previous pair, bar B
  s.fromMove([0xB0, 62, 127]); assert.deepStrictEqual(up.splice(0), []); }                                    // LEFT from bar B: bar A, local
// audition bound to the pad tap: ends when the pad is released (min 40 ms), short blip if the pad is already up
{ const { s, up } = make(); s.fromMove([0xB0, 42, 127]); s.tick(100); up.length = 0;
  s.fromMove([0x90, 68, 100]); s.tick(110); s.fromScript(txt('audition 60 100')); s.tick(120); up.splice(0);       // pad down, audition starts
  s.tick(500); assert.deepStrictEqual(up.splice(0), []);                                                         // still held: no off
  s.fromMove([0x80, 68, 0]); s.tick(520); s.tick(600); assert.ok(up.some(m => m[0] === 0x89 && m[1] === 60));    // released: off soon
  s.tick(1000); s.fromMove([0x90, 69, 100]); s.tick(1010); s.fromMove([0x80, 69, 0]); s.tick(1020);               // tap already released when the audition arrives
  up.length = 0; s.fromScript(txt('audition 62 90')); s.tick(1030); s.tick(1080); s.tick(1100);
  assert.deepStrictEqual(up, [[0x99, 62, 90], [0x89, 62, 0]]); }
console.log('surface_test: ok');
