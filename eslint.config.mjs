import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Supabase rows are untyped in this project, so `any` is how query results are handled today. Kept visible as a warning;
      // the proper fix is a typed Supabase client (generated types), which is a separate piece of work.
      "@typescript-eslint/no-explicit-any": "warn",
      // Loading data when a page opens (fetch in an effect, then set state) is the pattern used across the app and is not a defect.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
