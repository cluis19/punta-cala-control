#!/usr/bin/env python3
"""tokens.json -> tokens.css + tailwind.preset.cjs (single source of truth). Run: python3 gen_tokens.py"""
import json
t = json.load(open('tokens.json'))
def vars_for(theme): return "\n".join(f"  --color-{k}: {v};" for k, v in t['color'][theme].items())
css = ["/* Generated from tokens.json by gen_tokens.py. Do not edit by hand. */",
       ":root {", vars_for('light'),
       f"  --font-sans: {t['font']['sans']};", f"  --font-mono: {t['font']['mono']};"]
for k, v in t['type'].items():
    css += [f"  --text-{k}: {v['size']}px;", f"  --lh-{k}: {v['line']}px;", f"  --fw-{k}: {v['weight']};"]
for k, v in t['space'].items(): css.append(f"  --space-{k}: {v}px;")
for k, v in t['radius'].items(): css.append(f"  --radius-{k}: {v}px;")
for k, v in t['shadow'].items(): css.append(f"  --shadow-{k}: {v};")
for k in ('fast', 'base', 'slow', 'ease'): css.append(f"  --motion-{k}: {t['motion'][k]};")
css += [f"  --touch-min: {t['touch']['min']}px;", f"  --touch-primary: {t['touch']['primary']}px;",
        f"  --guest-max: {t['layout']['guest_max_width']}px;", f"  --staff-max: {t['layout']['staff_max_width']}px;",
        f"  --bottom-nav-h: {t['layout']['bottom_nav_height']}px;", f"  --sidebar-w: {t['layout']['sidebar_width']}px;",
        f"  --header-h: {t['layout']['header_height']}px;", "  color-scheme: light;", "}",
        "@media (prefers-color-scheme: dark) {", "  :root:not([data-theme=\"light\"]) {", vars_for('dark').replace("\n  --", "\n    --").replace("  --color", "    --color", 1),
        "    color-scheme: dark;", "  }", "}",
        ":root[data-theme=\"dark\"] {", vars_for('dark'), "  color-scheme: dark;", "}",
        "@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }"]
open('tokens.css', 'w').write("\n".join(css) + "\n")

colors = {k: f"var(--color-{k})" for k in t['color']['light'] if k != 'overlay'}
preset = {
 "theme": {"extend": {
   "colors": colors,
   "fontFamily": {"sans": ["var(--font-sans)"], "mono": ["var(--font-mono)"]},
   "fontSize": {k: [f"{v['size']}px", {"lineHeight": f"{v['line']}px", "fontWeight": str(v['weight'])}] for k, v in t['type'].items()},
   "spacing": {k: f"{v}px" for k, v in t['space'].items()},
   "borderRadius": {k: f"{v}px" for k, v in t['radius'].items()},
   "boxShadow": dict(t['shadow']),
   "minHeight": {"touch": f"{t['touch']['min']}px", "touch-primary": f"{t['touch']['primary']}px"},
   "minWidth": {"touch": f"{t['touch']['min']}px"},
   "maxWidth": {"guest": f"{t['layout']['guest_max_width']}px", "staff": f"{t['layout']['staff_max_width']}px"},
   "screens": {k: f"{v}px" for k, v in t['layout']['breakpoints'].items()},
 }}}
open('tailwind.preset.cjs', 'w').write("// Generated from tokens.json by gen_tokens.py. Use: presets: [require('./design/tailwind.preset.cjs')]\n"
  "// Components use bg-surface, text-muted, border-border-input... never raw hex.\nmodule.exports = " + json.dumps(preset, indent=2, ensure_ascii=False) + ";\n")
print("tokens.css and tailwind.preset.cjs written")
