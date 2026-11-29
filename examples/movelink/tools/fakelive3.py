#!/usr/bin/env python3
"""Stands in for the Live III's forcespoof + ForceLink.lua: dials the Move on 6770, paints the pads, sends Q-link names/values and
button LEDs, and prints every Force-protocol event the Move sends up. usage: fakelive3.py HOST [seconds] [ramp-fast|ramp-slow]
ramp-*: row 0/4 red, 1/5 green, 2/6 blue, 3/7 white ramps (7-bit, brighter to the right); slow paces one pad per 150 ms."""
import socket, sys, time, threading
host, secs = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 40
ramp = sys.argv[3] if len(sys.argv) > 3 else ''
s = socket.create_connection((host, 6770)); s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
def sx(*b): return bytes([0xF0, *b, 0xF7])
def txt(t): return sx(0x7D, 0x46, *t.encode())
def pad(idx, r, g, b): return sx(0x47, 0x7F, 0x40, 0x65, 0x00, 0x04, idx, r, g, b)

def reader():
    buf = b''
    while True:
        d = s.recv(256)
        if not d: print('closed'); break
        buf += d
        while len(buf) >= 3:
            m, buf = buf[:3], buf[3:]
            print(time.strftime('%H:%M:%S'), ' '.join('%02x' % x for x in m), flush=True)
threading.Thread(target=reader, daemon=True).start()

names = ['Cutoff', 'Reson', 'Attack', 'Decay', 'Sustain', 'Release', 'Delay', 'Mix']
vals = ['1.2kHz', '24%', '2.0ms', '310ms', '-3.0dB', '1.4s', '1/16', '+0.0']
for i in range(8):
    s.sendall(txt('qname %d %s|%d|0' % (i + 1, names[i], 10 * i + 20)))
    s.sendall(txt('qval %d %s|%d|0' % (i + 1, vals[i], 10 * i + 20)))
rows = [(127, 0, 0), (127, 64, 0), (100, 100, 0), (0, 127, 0), (0, 100, 100), (0, 0, 127), (80, 0, 127), (127, 0, 90)]
if ramp:
    for idx in range(64):
        col, ch = idx % 8, (idx // 8) % 4
        v = 127 * (col + 1) // 8
        rgb = [(v, 0, 0), (0, v, 0), (0, 0, v), (v, v, v)][ch]
        s.sendall(pad(idx, *rgb))
        if ramp == 'ramp-slow': time.sleep(0.15)
for idx in ([] if ramp else range(64)):     # one colour per row, brightness by column: the visible half shows the gradient
    r, g, b = rows[idx // 8]; k = (idx % 8 + 1) / 8
    s.sendall(pad(idx, int(r * k), int(g * k), int(b * k)))
for cc in (0x52, 0x49, 0x03, 0x04, 0x75, 0x01):   # play, rec, matrix, note, step, knobs: lit
    s.sendall(bytes([0xB0, cc, 3]))
t0 = time.time()
while time.time() - t0 < secs: time.sleep(0.2)
