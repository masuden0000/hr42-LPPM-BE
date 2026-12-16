const parser = require("@typescript-eslint/parser");
const plugin = require("@typescript-eslint/eslint-plugin");

module.exports = [
  { ignores: ["dist/**", "**/*.d.ts"] },
  {
    files: ["src/**/*.ts"],
    languageOptions: { parser, sourceType: "module" },
    plugins: { "@typescript-eslint": plugin },
    rules: { ...plugin.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
];
