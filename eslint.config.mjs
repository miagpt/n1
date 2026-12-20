import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  // Flat-конфиг под закреплённый ESLint/Next: правила Core Web Vitals.
  ...nextCoreWebVitals,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    ".static-stash/**",
    "next-env.d.ts",
  ]),
]);
