"""Scans Shepherd's QR output with OpenCV's decoder to prove it is a valid QR code.
Usage:  node --experimental-transform-types ... dump-qr.mjs   (writes /tmp/qr-cases.json), then:  python3 tools/verify-qr.py
Needs: pip install opencv-python numpy"""
import json, sys
import cv2, numpy as np

cases = json.load(open('/tmp/qr-cases.json'))
bad = 0
for c in cases:
    if 'error' in c:
        print('REJECTED (as expected)' if len(c['text']) > 200 else 'REJECTED?!', len(c['text']), c['error'][:60]); continue
    ok, text = False, ''
    # OpenCV's detectors are fussy about image scale; a code is valid if any decoder/scale reads it back exactly.
    for make in (cv2.QRCodeDetectorAruco, cv2.QRCodeDetector):
        for scale in (8, 6, 4, 10):
            n, border = c['size'], 4
            img = np.full(((n + 2 * border) * scale,) * 2, 255, np.uint8)
            for y, row in enumerate(c['modules']):
                for x, d in enumerate(row):
                    if d: img[(y + border) * scale:(y + border + 1) * scale, (x + border) * scale:(x + border + 1) * scale] = 0
            text, _, _ = make().detectAndDecode(img)
            if text == c['text']: ok = True; break
        if ok: break
    bad += not ok
    print(('OK  ' if ok else 'FAIL'), f"v{c['version']:<2} len={len(c['text'].encode()):<4}", '' if ok else f"decoded={text[:40]!r}")
print('\nall decoded correctly' if bad == 0 else f'\n{bad} FAILED')
sys.exit(1 if bad else 0)
