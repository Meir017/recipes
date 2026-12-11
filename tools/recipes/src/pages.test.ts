import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { extractRecipe } from "./data.ts";
import { renderRecipe } from "./render.ts";
import { extractIndex, renderIndex } from "./index.ts";

const root = new URL("../../../", import.meta.url);
const template = await Bun.file(
  new URL(".github/skills/create-recipe/assets/recipe-template.html", root),
).text();
test("index matches its JSON and registers every recipe exactly once", async () => {
  const html = (await Bun.file(new URL("index.html", root)).text()).replace(
    /\r\n/g,
    "\n",
  );
  const data = extractIndex(html);
  const template = await Bun.file(
    new URL("../assets/index-template.html", import.meta.url),
  ).text();
  const locale = html.match(/<html\b[^>]*\blang="([^"]+)"/)?.[1];
  expect(renderIndex(data, template, locale)).toBe(html);
  const recipes = (await readdir(root)).filter(
    (name) => name.endsWith(".html") && name !== "index.html",
  );
  expect(data.recipes.map((recipe) => `${recipe.id}.html`).sort()).toEqual(
    recipes.sort(),
  );
});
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
