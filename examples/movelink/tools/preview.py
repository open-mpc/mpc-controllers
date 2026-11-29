#!/usr/bin/env python3
"""Render tools/preview.mjs output (q_*.json) into one scaled PNG. usage: preview.py DIR OUT.png"""
import json, sys, glob
from PIL import Image, ImageDraw, ImageFont
d, out = sys.argv[1], sys.argv[2]
F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 8)
S = 4
files = sorted(glob.glob(d + '/q_*.json'))
sheet = Image.new('RGB', (len(files) * (128 * S + 10) + 10, 64 * S + 20), (40, 40, 40))
for k, f in enumerate(files):
    im = Image.new('1', (128, 64), 0); dr = ImageDraw.Draw(im); dr.fontmode = '1'
    for op, *a in json.load(open(f)):
        if op == 'fill': x, y, w, h, c = a; w > 0 and h > 0 and dr.rectangle([x, y, x + w - 1, y + h - 1], fill=c)
        elif op == 'rect': x, y, w, h, c = a; dr.rectangle([x, y, x + w - 1, y + h - 1], outline=c)
        elif op == 'pixel': dr.point((a[0], a[1]), fill=a[2])
        elif op == 'text': dr.text((a[0], a[1] - 1), a[2], font=F, fill=a[3])
    rgb = im.convert('RGB'); px = rgb.load()
    for y in range(64):
        for x in range(128): px[x, y] = (255, 190, 60) if px[x, y][0] else (12, 12, 12)
    sheet.paste(rgb.resize((128 * S, 64 * S), Image.NEAREST), (10 + k * (128 * S + 10), 10))
sheet.save(out)
