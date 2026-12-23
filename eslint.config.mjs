import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const rawControls = [
  {
    selector: "JSXOpeningElement[name.name=/^(button|input|textarea|select|label|dialog)$/]",
    message: "Use the shadcn primitives in @/components/ui or the compositions in @/components/shared.",
  },
  {
    selector: "JSXAttribute[name.name='data-tip']",
    message: "Use Tip or IconButton from @/components/shared/kit.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Every control comes from the shadcn layer. FilePick owns the one native
  // file input; components/ui owns the rest.
  {
    files: ["src/app/**/*.tsx", "src/components/**/*.tsx"],
    ignores: ["src/components/ui/**", "src/components/shared/file-pick.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...rawControls,
      ],
    },
  },
  // The tools* variants style the Tools page and floating nav, and belong to it alone.
  {
    files: ["src/app/**/*.tsx", "src/components/**/*.tsx"],
    ignores: ["src/components/ui/**", "src/components/shared/file-pick.tsx", "src/components/{tools,shell}/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...rawControls,
        {
          selector: "JSXAttribute[name.name='variant'][value.value=/^tools[A-Z]/]",
          message: "tools* variants are reserved for the Tools page and floating nav.",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Not app source: native shell, evidence screenshots, static worker scripts.
    "android/**",
    "qa-evidence/**",
    "public/**",
  ]),
]);

export default eslintConfig;
