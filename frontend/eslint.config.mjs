import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const TYPE_MESSAGE = "Use the type scale: text-xs, text-sm, text-base, text-lg, text-title, text-headline or text-display.";
const TYPE_SCALE = [
  { selector: "Literal[value=/(^|[ :])text-([[](clamp|[0-9])|[2-9]?xl( |$))/]", message: TYPE_MESSAGE },
  { selector: "TemplateElement[value.raw=/(^|[ :])text-([[](clamp|[0-9])|[2-9]?xl( |$))/]", message: TYPE_MESSAGE },
];

const config = [
  { ignores: [".next/**", "node_modules/**", "test-results/**", "playwright-report/**", "src/lib/supabase/database.types.ts", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // Legacy AI pages stay behind NEXT_PUBLIC_FEATURE_AI until they're rebuilt (Phase 6).
    files: ["src/app/resume/**", "src/app/simulator/**", "src/components/JakesResumePreview.tsx", "src/lib/ai-legacy.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "warn", "@typescript-eslint/no-unused-vars": "warn", "react-hooks/exhaustive-deps": "warn" },
  },
  {
    // One type scale (tailwind.config.ts fontSize). Arbitrary or retired sizes are what made every page drift.
    files: ["src/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...TYPE_SCALE] },
  },
  {
    // Pages and components get data through src/lib/data modules, never by writing queries.
    // Flat config replaces a rule per file, so this block repeats the type-scale selectors.
    files: ["src/components/**/*.{ts,tsx}", "src/app/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...TYPE_SCALE,
        {
          selector: "CallExpression[callee.property.name=/^(from|rpc)$/]:not([callee.object.name=/Array$/])",
          message: "Query the database through a src/lib/data module, not from UI code.",
        },
      ],
    },
  },
];

export default config;
