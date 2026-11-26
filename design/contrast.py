#!/usr/bin/env python3
"""WCAG 2.x contrast check for tokens.json. Usage: python3 contrast.py tokens.json
AA floor: 4.5:1 body text, 3:1 large text / non-text (borders, focus ring, icons). Exits 1 on any failure."""
import json, sys

def lum(h):
    h = h.lstrip('#'); r, g, b = (int(h[i:i+2], 16) / 255 for i in (0, 2, 4))
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)

def ratio(a, b):
    la, lb = lum(a), lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)

def main(path):
    t = json.load(open(path)); fails = 0; total = 0
    for theme in ('light', 'dark'):
        c = t['color'][theme]
        print(f"\n== {theme} ==")
        for p in t['pairs']:
            r = ratio(c[p['fg']], c[p['bg']]); ok = r >= p['min']; total += 1
            fails += (not ok)
            print(f"{'PASS' if ok else 'FAIL'} {r:5.2f}:1 (min {p['min']})  {p['fg']} on {p['bg']}  [{p['use']}]  {c[p['fg']]} / {c[p['bg']]}")
    print(f"\n{total - fails}/{total} pairs pass, {fails} fail")
    return 1 if fails else 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else 'tokens.json'))
