import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { basename, join } from "node:path";
import { extractRecipe } from "./data.ts";
import { extractIndex, type IndexData } from "./index.ts";
import type { RecipeData } from "./types.ts";

export const repositoryRoot =
  process.env.RECIPES_ROOT ??
  fileURLToPath(new URL("../../../", import.meta.url));
export type SitePage =
  | { kind: "index"; slug: string; locale: string; data: IndexData }
  | { kind: "recipe"; slug: string; locale: string; data: RecipeData };

export async function readPage(
  path: string,
  requestedLocale?: string,
): Promise<SitePage> {
  const html = await readFile(path, "utf8");
  const locale =
    requestedLocale ?? html.match(/<html\b[^>]*\blang="([^"]+)"/i)?.[1];
  const isIndex = /<script\b[^>]*\sid\s*=\s*(["'])index-data\1(?:\s|>)/i.test(
    html,
  );
  const page = isIndex
    ? { kind: "index" as const, data: extractIndex(html) }
    : { kind: "recipe" as const, data: extractRecipe(html) };
  const { data } = page;
  const selected = locale?.includes("{{")
    ? data.defaultLocale
    : (locale ?? data.defaultLocale);
  if (!Object.hasOwn(data.locales, selected))
    throw new Error(`Unsupported locale: ${selected}`);
  const slug = basename(path, ".html");
  return { ...page, slug, locale: selected };
}

export async function loadPages(
  input?: string,
  locale?: string,
  root = repositoryRoot,
) {
  if (input) return [await readPage(input, locale)];
  const names = (await readdir(root))
    .filter((name) => name.endsWith(".html"))
    .sort();
  const pages = await Promise.all(
    names.map((name) => readPage(join(root, name), locale)),
  );
  const index = pages.find((page) => page.kind === "index");
  if (!index || index.kind !== "index" || index.slug !== "index")
    throw new Error("The site needs index.html with index-data");
  const recipes = pages.filter((page) => page.kind === "recipe");
  for (const page of recipes)
    if (page.slug !== page.data.id)
      throw new Error(`${page.slug}.html must match recipe id ${page.data.id}`);
  const registered = index.data.recipes.map((recipe) => recipe.id).sort();
  if (
    JSON.stringify(registered) !==
    JSON.stringify(recipes.map((page) => page.slug).sort())
  )
    throw new Error("Index must register every root recipe exactly once");
  return pages;
}
