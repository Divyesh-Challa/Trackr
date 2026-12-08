import type { Config } from "tailwindcss";

// Palettes used by the UI are CSS variables (src/app/theme.css) so dark mode can swap the
// whole scale at once instead of every component carrying dark: variants.
const themed = (name: string) =>
  Object.fromEntries(
    ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"].map((shade) => [
      shade,
      `rgb(var(--c-${name}-${shade}) / <alpha-value>)`,
    ])
  );

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx}", // board.ts holds column accent classes
  ],
  darkMode: "class",
  theme: {
    // The whole type scale. Anything else fails lint (eslint.config.mjs): one size per role keeps a hierarchy.
    fontSize: {
      xs: ["0.75rem", { lineHeight: "1rem" }],
      sm: ["0.875rem", { lineHeight: "1.25rem" }],
      base: ["1rem", { lineHeight: "1.5rem" }],
      lg: ["1.25rem", { lineHeight: "1.75rem", letterSpacing: "-0.01em" }],
      title: ["2rem", { lineHeight: "1.1", letterSpacing: "-0.035em", fontWeight: "700" }],
      headline: ["clamp(2rem, 3.6vw, 3rem)", { lineHeight: "1.05", letterSpacing: "-0.04em", fontWeight: "700" }],
      display: ["clamp(2.5rem, 6vw, 5.5rem)", { lineHeight: "1", letterSpacing: "-0.045em", fontWeight: "700" }],
    },
    extend: {
      fontFamily: {
        // Zilla Slab is only the wordmark; headlines are Bricolage Grotesque, text Geist, numbers and meta lines Geist Mono.
        wordmark: ["var(--font-wordmark)", "Zilla Slab", "Georgia", "serif"],
        display: ["var(--font-display)", "var(--font-sans)", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        sans: ["var(--font-sans)", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        background: "rgb(var(--background) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        accent: {
          DEFAULT: "rgb(var(--accent) / <alpha-value>)",
          hover: "rgb(var(--accent-hover) / <alpha-value>)",
          ink: "rgb(var(--accent-ink) / <alpha-value>)",
        },
        stage: {
          DEFAULT: "rgb(var(--stage) / <alpha-value>)",
          raised: "rgb(var(--stage-raised) / <alpha-value>)",
          line: "rgb(var(--stage-line) / <alpha-value>)",
          ink: "rgb(var(--stage-ink) / <alpha-value>)",
          muted: "rgb(var(--stage-muted) / <alpha-value>)",
        },
        slate: themed("slate"),
        blue: themed("blue"),
        // One accent hue: the old violet/purple/sky/indigo uses all read as the blueprint blue.
        violet: themed("blue"),
        purple: themed("blue"),
        sky: themed("blue"),
        indigo: themed("blue"),
        emerald: themed("emerald"),
        rose: themed("rose"),
        red: themed("red"),
        amber: themed("amber"),
      },
      // Elevation lives in theme.css so dark mode can swap it. `shadow-sm` is the hairline ring
      // raised surfaces use in place of a border; the larger steps are for things that float.
      boxShadow: {
        xs: "var(--shadow-xs)",
        sm: "var(--shadow-sm)",
        DEFAULT: "var(--shadow)",
        md: "var(--shadow-md)",
        lg: "var(--shadow-lg)",
        xl: "var(--shadow-xl)",
        "2xl": "var(--shadow-2xl)",
      },
      // Controls 8px, cards 14px, panels 18px, sheets 24px; chips and pills stay rounded-full.
      borderRadius: {
        md: "8px",
        lg: "10px",
        xl: "14px",
        "2xl": "18px",
        "3xl": "24px",
      },
      // Every `transition` utility uses the shared motion tokens in theme.css.
      transitionTimingFunction: {
        DEFAULT: "var(--ease-out)",
        out: "var(--ease-out)",
        spring: "var(--ease-spring)",
      },
      transitionDuration: {
        DEFAULT: "var(--dur-fast)",
        fast: "var(--dur-fast)",
        base: "var(--dur)",
        slow: "var(--dur-slow)",
      },
    },
  },
  plugins: [],
};
export default config;
