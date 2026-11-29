// Offline render of module/qlinks.mjs to PBM files (no device). usage: node tools/preview.mjs OUTDIR
// Writes the draw calls as JSON ops; tools/preview.py renders them with a real font. width() is a stand-in (5 px/char).
import { draw } from '../module/qlinks.mjs';
import fs from 'fs';
const out = process.argv[2] || '.';
const params = [['Cutoff', 73, '1.2kHz'], ['Reson', 30, '24%'], ['Attack', 5, '2.0ms'], ['Decay', 64, '310ms'], ['Sustain', 100, '-3.0dB'], ['Release', 88, '1.4s'], ['Delay', 20, '1/16'], ['Mix', 50, '+0.0']]
    .map(([name, value, disp], i) => ({ name, value, disp, bipolar: i === 7, full: name === 'Reson' ? 'Resonance' : name }));
function surface() {
    const ops = [];
    const r = (op) => (...a) => { ops.push([op, ...a]); };
    const g = { ops, width: s => s.length * 5, text: r('text'), fill: r('fill'), pixel: r('pixel'),
        rect(x, y, w, h, c) { ops.push(['rect', x, y, w, h, c]); } };
    return g;
}
for (const [layout, touched] of [['C', -1], ['C', 4]]) {
    const g = surface();
    draw(g, { title: 'FILTER', page: 1, pages: 3, touched, params }, layout);
    fs.writeFileSync(`${out}/q_${layout}${touched}.json`, JSON.stringify(g.ops));
}
