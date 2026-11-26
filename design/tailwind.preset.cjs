// Generated from tokens.json by gen_tokens.py. Use: presets: [require('./design/tailwind.preset.cjs')]
// Components use bg-surface, text-muted, border-border-input... never raw hex.
module.exports = {
  "theme": {
    "extend": {
      "colors": {
        "bg": "var(--color-bg)",
        "surface": "var(--color-surface)",
        "surface-2": "var(--color-surface-2)",
        "border": "var(--color-border)",
        "border-input": "var(--color-border-input)",
        "text": "var(--color-text)",
        "text-muted": "var(--color-text-muted)",
        "accent": "var(--color-accent)",
        "accent-hover": "var(--color-accent-hover)",
        "on-accent": "var(--color-on-accent)",
        "accent-soft": "var(--color-accent-soft)",
        "on-accent-soft": "var(--color-on-accent-soft)",
        "danger": "var(--color-danger)",
        "on-danger": "var(--color-on-danger)",
        "danger-soft": "var(--color-danger-soft)",
        "on-danger-soft": "var(--color-on-danger-soft)",
        "success": "var(--color-success)",
        "success-soft": "var(--color-success-soft)",
        "on-success-soft": "var(--color-on-success-soft)",
        "warning-soft": "var(--color-warning-soft)",
        "on-warning-soft": "var(--color-on-warning-soft)",
        "warning-border": "var(--color-warning-border)",
        "focus-ring": "var(--color-focus-ring)"
      },
      "fontFamily": {
        "sans": [
          "var(--font-sans)"
        ],
        "mono": [
          "var(--font-mono)"
        ]
      },
      "fontSize": {
        "xs": [
          "12px",
          {
            "lineHeight": "16px",
            "fontWeight": "500"
          }
        ],
        "sm": [
          "14px",
          {
            "lineHeight": "20px",
            "fontWeight": "400"
          }
        ],
        "base": [
          "16px",
          {
            "lineHeight": "24px",
            "fontWeight": "400"
          }
        ],
        "lg": [
          "18px",
          {
            "lineHeight": "26px",
            "fontWeight": "600"
          }
        ],
        "xl": [
          "22px",
          {
            "lineHeight": "28px",
            "fontWeight": "650"
          }
        ],
        "2xl": [
          "28px",
          {
            "lineHeight": "34px",
            "fontWeight": "700"
          }
        ],
        "3xl": [
          "36px",
          {
            "lineHeight": "42px",
            "fontWeight": "700"
          }
        ]
      },
      "spacing": {
        "0": "0px",
        "1": "4px",
        "2": "8px",
        "3": "12px",
        "4": "16px",
        "5": "20px",
        "6": "24px",
        "8": "32px",
        "10": "40px",
        "12": "48px",
        "16": "64px"
      },
      "borderRadius": {
        "sm": "6px",
        "md": "10px",
        "lg": "16px",
        "full": "999px"
      },
      "boxShadow": {
        "sm": "0 1px 2px rgba(19,35,46,0.08)",
        "md": "0 4px 14px rgba(19,35,46,0.12)",
        "lg": "0 12px 32px rgba(19,35,46,0.18)"
      },
      "minHeight": {
        "touch": "44px",
        "touch-primary": "48px"
      },
      "minWidth": {
        "touch": "44px"
      },
      "maxWidth": {
        "guest": "560px",
        "staff": "1200px"
      },
      "screens": {
        "sm": "480px",
        "md": "768px",
        "lg": "1024px",
        "xl": "1280px"
      }
    }
  }
};
