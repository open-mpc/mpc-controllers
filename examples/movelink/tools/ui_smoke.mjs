// Runs module/ui.js against stub host functions: catches exceptions in init / midi / tick. usage: node tools/ui_smoke.mjs
const out = { led: [], tx: [], set: [] };
Object.assign(globalThis, {
    print() {}, fill_rect() {}, draw_rect() {}, set_pixel() {}, clear_screen() {}, text_width: s => s.length * 5,
    move_midi_internal_send: m => out.led.push(m),
    host_module_set_param: (k, v) => out.tx.push([k, v]),
    host_module_get_param: k => (k === 'peers' ? '1' : ''),
});
await import('../module/ui.js');
const mv = d => globalThis.onMidiMessageInternal(d);
globalThis.init();
for (let i = 0; i < 5; i++) globalThis.tick();
console.log('init+tick ok, led packets', out.led.length);
for (const [name, cc] of [['note', 42], ['step', 41], ['matrix', 43], ['knobs', 40]]) {
    out.tx.length = 0;
    mv([0xB0, cc, 127]); mv([0xB0, cc, 0]);
    globalThis.tick();
    console.log(name, 'tx', JSON.stringify(out.tx));
}
mv([0x90, 68, 100]); mv([0x80, 68, 0]); mv([0xB0, 88, 127]); mv([0x90, 16, 100]); globalThis.tick();
console.log('pads/steps/mute ok');
