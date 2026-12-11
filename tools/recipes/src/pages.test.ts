import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { extractRecipe } from "./data.ts";
import { renderRecipe } from "./render.ts";

const root = new URL("../../../", import.meta.url);
const template = await Bun.file(
  new URL(".github/skills/create-recipe/assets/recipe-template.html", root),
).text();
for (const name of (await readdir(root)).filter(
  (name) => name.endsWith(".html") && name !== "index.html",
)) {
  test(`${name} matches its validated recipe data and current template`, async () => {
    const html = await Bun.file(new URL(name, root)).text();
    const data = extractRecipe(html);
    const locale = html.match(/<html\b[^>]*\blang="([^"]+)"/)?.[1];
    expect(renderRecipe(data, template, locale)).toBe(html);
  });
}
