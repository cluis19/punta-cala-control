/** Tokens come from ../design (generated preset). Components use role names, never raw hex. */
module.exports = {
  presets: [require('./tailwind.preset.cjs')],
  content: ['./src/**/*.{ts,tsx}'],
  corePlugins: { preflight: false }, // components.css owns the base styles
};
