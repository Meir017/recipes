import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPages, readPage, repositoryRoot } from "./site-data.ts";
import { serializeRecipe } from "./render.ts";

const temporary: string[] = [];
afterEach(async () => {
  for (const directory of temporary.splice(0))
    await rm(directory, { recursive: true, force: true });
});
async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "recipe-site-test-"));
  temporary.push(directory);
  const page = await readPage(join(repositoryRoot, "index.html"));
  if (page.kind !== "index") throw new Error("Missing index fixture");
  page.data.recipes = page.data.recipes.filter(
    (recipe) => recipe.id === "mushroom-cannelloni",
  );
  await Bun.write(
    join(directory, "index.html"),
    `<html lang="he"><script type="application/json" id="index-data">${serializeRecipe(page.data)}</script></html>`,
  );
  return directory;
}

test("full-site builds reject missing index registrations and mismatched recipe filenames", async () => {
  const directory = await fixture();
  await expect(loadPages(undefined, undefined, directory)).rejects.toThrow(
    "Index must register",
  );
  await Bun.write(
    join(directory, "wrong-name.html"),
    Bun.file(join(repositoryRoot, "mushroom-cannelloni.html")),
  );
  await expect(loadPages(undefined, undefined, directory)).rejects.toThrow(
    "must match recipe id",
  );
});

test("full-site discovery preserves locales and accepts every registered page exactly once", async () => {
  const directory = await fixture();
  await Bun.write(
    join(directory, "mushroom-cannelloni.html"),
    Bun.file(join(repositoryRoot, "mushroom-cannelloni.html")),
  );
  const pages = await loadPages(undefined, undefined, directory);
  expect(pages.map((page) => [page.slug, page.locale])).toEqual([
    ["index", "he"],
    ["mushroom-cannelloni", "he"],
  ]);
  await expect(loadPages(undefined, "fr", directory)).rejects.toThrow(
    "Unsupported locale",
  );
});
