import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";

process.env.RECIPES_ROOT = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  site: "https://meir017.github.io",
  base: "/recipes",
  srcDir: "./site",
  outDir: process.env.RECIPES_OUTPUT || "./dist",
  output: "static",
  trailingSlash: "ignore",
  compressHTML: false,
  build: { format: "file", inlineStylesheets: "always" },
  vite: { build: { minify: false } },
});
