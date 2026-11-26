# design/

| file | what |
| --- | --- |
| `tokens.json` | design tokens by role (light + dark), type scale, spacing, radius, shadow, motion, layout, contrast pairs |
| `tokens.css` | generated custom properties (light, dark by `prefers-color-scheme` or `data-theme`) |
| `tailwind.preset.cjs` | generated Tailwind preset mapping the tokens |
| `gen_tokens.py` | `python3 gen_tokens.py` regenerates the two files above from `tokens.json` |
| `contrast.py` | `python3 contrast.py tokens.json` checks every text/non-text pair against WCAG AA (exits 1 on a failure) |
| `components.md` | component specs and writing rules |
| `primitives/` | `index.html` (open in a browser), `components.css`, `floorplan.js` |
| `screenshots/` | our own captures of the primitives (not of any competitor) |

Change a colour: edit `tokens.json`, run `gen_tokens.py` then `contrast.py`.
