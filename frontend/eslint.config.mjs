import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const TYPE_MESSAGE = "Use the type scale: text-xs, text-sm, text-base, text-lg, text-title, text-headline or text-display.";
const TYPE_SCALE = [
  { selector: "Literal[value=/(^|[ :])text-([[](clamp|[0-9])|[2-9]?xl( |$))/]", message: TYPE_MESSAGE },
  { selector: "TemplateElement[value.raw=/(^|[ :])text-([[](clamp|[0-9])|[2-9]?xl( |$))/]", message: TYPE_MESSAGE },
];
// Three radii: rounded-lg for controls, rounded-xl for cards and panels, rounded-full for pills and avatars.
const SHAPE_MESSAGE = "Use the radius scale: rounded-lg (controls), rounded-xl (cards, panels, menus) or rounded-full (pills).";
const SHAPE_RE = "/(^|[ :])rounded(-[tblrse]{1,2})?(-(sm|md|2xl|3xl|[[][^\\]]*[\\]]))?( |$)/";
// The user's "day I did it" is their local date, never the UTC date from toISOString.
const DATE_MESSAGE = "Use the user's local date: localIsoDate() in browser code, userToday() on the server (lib/application-lifecycle.ts).";
const DATE_RULES = [
  {
    selector: "CallExpression[callee.property.name='slice'][callee.object.callee.property.name='toISOString'][arguments.0.value=0][arguments.1.value=10]",
    message: DATE_MESSAGE,
  },
  {
    selector: "MemberExpression[computed=true][property.value=0][object.callee.property.name='split'][object.arguments.0.value='T'][object.callee.object.callee.property.name='toISOString']",
    message: DATE_MESSAGE,
  },
];
const STYLE_RULES = [
  ...DATE_RULES,
  ...TYPE_SCALE,
  { selector: `Literal[value=${SHAPE_RE}]`, message: SHAPE_MESSAGE },
  { selector: `TemplateElement[value.raw=${SHAPE_RE}]`, message: SHAPE_MESSAGE },
];

const config = [
  { ignores: [".next/**", ".open-next/**", ".wrangler/**", "node_modules/**", "test-results/**", "playwright-report/**", "src/lib/supabase/database.types.ts", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // Legacy AI pages stay behind NEXT_PUBLIC_FEATURE_AI until they're rebuilt (Phase 6).
    files: ["src/app/resume/**", "src/app/simulator/**", "src/components/JakesResumePreview.tsx", "src/lib/ai-legacy.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "warn", "@typescript-eslint/no-unused-vars": "warn", "react-hooks/exhaustive-deps": "warn" },
  },
  {
    // One type scale (tailwind.config.ts fontSize) and three radii. Arbitrary or retired values are what made every page drift.
    files: ["src/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...STYLE_RULES] },
  },
  {
    // Pages and components get data through src/lib/data modules, never by writing queries.
    // Flat config replaces a rule per file, so this block repeats the style selectors.
    files: ["src/components/**/*.{ts,tsx}", "src/app/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...STYLE_RULES,
        {
          selector: "CallExpression[callee.property.name=/^(from|rpc)$/]:not([callee.object.name=/Array$/])",
          message: "Query the database through a src/lib/data module, not from UI code.",
        },
      ],
    },
  },
  {
    // Files stay under ~400 lines; split by job (filters, detail, dialog, list).
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/supabase/database.types.ts", "src/content/**"],
    rules: { "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }] },
  },
  {
    // split pending: remove a file from this list when it is split under 400 lines.
    files: [
      "src/app/Landing.tsx",
      "src/app/discover/DiscoverView.tsx",
      "src/app/onboarding/OnboardingWizard.tsx",
      "src/components/tracker/TrackerBoard.tsx",
      "src/lib/api.ts",
    ],
    rules: { "max-lines": "off" },
  },
];

export default config;
