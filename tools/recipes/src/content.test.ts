import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { parseRecipe, recipeDataScript } from "./data.ts";
import { parseIndex } from "./index.ts";
import { loadPages, repositoryRoot } from "./site-data.ts";

const directory = join(repositoryRoot, "tools", "recipes", "site", "content");
const pages = await loadPages();

test("extracted content contains exactly the registered recipes and index", async () => {
  expect((await readdir(directory)).sort()).toEqual(["index.json", "recipes"]);
  expect((await readdir(join(directory, "recipes"))).sort()).toEqual(
    pages
      .filter((page) => page.kind === "recipe")
      .map((page) => `${page.slug}.json`)
      .sort(),
  );
});

for (const page of pages) {
  test(`${page.slug}: extracted JSON preserves every original field and embedded media payload`, async () => {
    const path =
      page.kind === "index"
        ? join(directory, "index.json")
        : join(directory, "recipes", `${page.slug}.json`);
    const extracted: unknown = await Bun.file(path).json();
    const html = await Bun.file(
      join(repositoryRoot, `${page.slug}.html`),
    ).text();
    const original: unknown = JSON.parse(
      recipeDataScript(
        html,
        page.kind === "index" ? "index-data" : "recipe-data",
      ).json,
    );
    if (page.kind === "index") parseIndex(extracted);
    else parseRecipe(extracted);
    expect(extracted).toEqual(original);
  });
}
