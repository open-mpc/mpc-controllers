#!/usr/bin/env python3
"""Spike client: connect to the MoveLink dsp, print Move events, light pads on request.
usage: client.py HOST [light]   ('light' paints the 32 pads once a second with a rotating colour)"""
import socket, sys, time, threading
host = sys.argv[1]
s = socket.create_connection((host, 7790)); s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

def rd():
    buf = b''
    while True:
        d = s.recv(64)
        if not d: print('closed'); break
        buf += d
        while len(buf) >= 3:
            print(time.strftime('%H:%M:%S'), ' '.join('%02x' % b for b in buf[:3])); buf = buf[3:]
threading.Thread(target=rd, daemon=True).start()
c = 0
while True:
    if len(sys.argv) > 2:
        c = (c + 7) % 127 + 1
        s.sendall(b''.join(bytes([0x90, n, c]) for n in range(68, 100)))
    time.sleep(1)
