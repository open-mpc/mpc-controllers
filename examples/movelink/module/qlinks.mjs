/* Q-link page renderer for the Move's 128x64 1-bit display.
 * Pure drawing on a `g` surface {text(x,y,s,c), fill(x,y,w,h,c), rect(x,y,w,h,c), pixel(x,y,c), width(s)}, so the same code
 * runs on the device and in the offline preview (tools/preview.mjs).
 * state = {title, page, pages, touched (-1 none), params: [{name, value 0..127, bipolar}] x8}
 * Layout 'A': 8 bars over the knobs, staggered labels with leaders, header = title or the touched knob.
 * Layout 'B': 8 rows of label | bar | value. */

function fit(g, s, maxW) {
    while (s.length > 1 && g.width(s) > maxW) s = s.slice(0, -1);
    return s;
}

function bar(g, x, y, w, h, v, bipolar, vertical) {
    g.rect(x, y, w, h, 1);
    const ix = x + 2, iy = y + 2, iw = w - 4, ih = h - 4;
    if (iw <= 0 || ih <= 0) return;
    const f = v / 127;
    if (vertical) {
        if (bipolar) {
            const mid = iy + Math.floor(ih / 2), n = Math.round((f - 0.5) * ih);
            if (n >= 0) g.fill(ix, mid - n, iw, n + 1, 1); else g.fill(ix, mid, iw, -n + 1, 1);
            g.fill(x - 1, mid, 2, 1, 1); g.fill(x + w - 1, mid, 2, 1, 1);   // centre ticks poke out of the frame
        } else {
            const n = Math.round(f * ih);
            if (n) g.fill(ix, iy + ih - n, iw, n, 1);
        }
    } else if (bipolar) {
        const mid = ix + Math.floor(iw / 2), n = Math.round((f - 0.5) * iw);
        if (n >= 0) g.fill(mid, iy, n + 1, ih, 1); else g.fill(mid + n, iy, -n + 1, ih, 1);
    } else {
        const n = Math.round(f * iw);
        if (n) g.fill(ix, iy, n, ih, 1);
    }
}

function header(g, s, right) {
    g.fill(0, 0, 128, 9, 1);
    g.text(2, 1, s, 0);
    if (right) g.text(126 - g.width(right), 1, right, 0);
}

export function drawA(g, st) {
    const t = st.touched, p = st.params[t];
    header(g, t >= 0 ? fit(g, p.name.toUpperCase(), 80) + ' ' + p.value : st.title, st.page + 1 + '/' + st.pages);
    const top = 12, h = 30;
    for (let i = 0; i < 8; i++) {
        const x = i * 16 + 2, q = st.params[i];
        bar(g, x, top, 12, h, q.value, q.bipolar, true);
        if (i === t) g.rect(x - 2, top - 1, 16, h + 2, 1);
        const lab = fit(g, q.name, 31);
        if (i % 2 === 0) {
            g.fill(x, top + h, 1, 3, 1);                     // tick at the bar's left edge
            g.text(x, 45, lab, 1);
        } else {
            for (let y = top + h; y < 63; y += 2) g.pixel(x + 11, y, 1);   // dotted leader at the right edge
            g.text(x + 12 - g.width(lab), 54, lab, 1);
        }
    }
}

const disp = q => q.disp !== undefined ? q.disp : '' + q.value;

/* B: one row per knob: label | bar | value text (value column fits ~8 chars, for "-6.0dB", "1/8 dot" ...). */
export function drawB(g, st) {
    for (let i = 0; i < 8; i++) {
        const y = i * 8, q = st.params[i], on = i === st.touched ? 0 : 1;
        if (i === st.touched) g.fill(0, y, 128, 8, 1);
        g.text(1, y, fit(g, q.name, 42), on);
        const x0 = 46, w = 40;
        if (i === st.touched) { g.rect(x0, y + 1, w, 6, 0); g.fill(x0 + 1, y + 2, Math.round((w - 2) * q.value / 127), 4, 0); }
        else bar(g, x0, y + 1, w, 6, q.value, q.bipolar, false);
        const v = fit(g, disp(q), 38);
        g.text(127 - g.width(v), y, v, on);
    }
}

/* C: two columns of four knobs (1-4 left, 5-8 right); each cell is label + value over a full-width bar. */
export function drawC(g, st) {
    for (let i = 0; i < 8; i++) {
        const x0 = (i >> 2) * 65 + 2, y = (i & 3) * 15, q = st.params[i], on = i === st.touched ? 0 : 1, w = 60;
        if (i === st.touched) g.fill(x0 - 2, y, 64, 9, 1);
        const v = fit(g, disp(q), 40);          // the value wins; the label gives up space
        g.text(x0, y + 1, fit(g, q.name, w - g.width(v) - 3), on);
        g.text(x0 + w - g.width(v), y + 1, v, on);
        bar(g, x0, y + 10, w, 5, q.value, q.bipolar, false);
    }
    for (let y = 0; y < 60; y += 2) g.pixel(64, y, 1);
    // page markers along the bottom edge: one 5x2 block per page, the current one solid, the others hollow
    const n = st.pages, x = 64 - Math.floor((n * 7 - 2) / 2);
    for (let p = 0; p < n; p++) {
        g.fill(x + p * 7, 62, 5, 2, 1);
        if (p !== st.page) g.fill(x + p * 7 + 1, 62, 3, 2, 0);
    }
}

/* D: compact 7px rows for all eight, plus a footer that spells out the touched knob (full name + value text). */
export function drawD(g, st) {
    for (let i = 0; i < 8; i++) {
        const y = i * 7, q = st.params[i], on = i === st.touched ? 0 : 1;
        if (i === st.touched) g.fill(0, y, 128, 7, 1);
        g.text(1, y, fit(g, q.name, 42), on);
        const x0 = 46, w = 38;
        if (i === st.touched) { g.rect(x0, y + 1, w, 5, 0); g.fill(x0 + 1, y + 2, Math.round((w - 2) * q.value / 127), 3, 0); }
        else bar(g, x0, y + 1, w, 5, q.value, q.bipolar, false);
        const v = fit(g, disp(q), 40);
        g.text(127 - g.width(v), y, v, on);
    }
    const t = st.touched >= 0 ? st.params[st.touched] : null;
    g.fill(0, 56, 128, 8, 1);
    if (t) {
        const v = disp(t);
        g.text(2, 57, fit(g, (t.full || t.name).toUpperCase(), 124 - g.width(v) - 6), 0);
        g.text(126 - g.width(v), 57, v, 0);
    } else {
        g.text(2, 57, st.title, 0);
        const pg = st.page + 1 + '/' + st.pages;
        g.text(126 - g.width(pg), 57, pg, 0);
    }
}

export const LAYOUTS = ['C', 'B', 'D', 'A'];
export function draw(g, st, layout) { ({ A: drawA, B: drawB, C: drawC, D: drawD }[layout] || drawB)(g, st); }
