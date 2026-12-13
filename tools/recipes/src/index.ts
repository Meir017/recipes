import {
  array,
  choice,
  id,
  object,
  recipeDataScript,
  readEmbeddedImage,
  string,
  url,
} from "./data.ts";
import type { EmbeddedImage, Localized } from "./types.ts";

const UI_KEYS = [
  "skip",
  "navigation",
  "recipes",
  "search",
  "searchPlaceholder",
  "clear",
  "resultsCount",
  "noResults",
  "searchHelp",
  "openRecipe",
  "project",
  "noScript",
  "darkMode",
] as const;
export interface IndexData {
  schemaVersion: 1;
  defaultLocale: string;
  locales: Record<string, { dir: "rtl" | "ltr"; ui: Record<string, string> }>;
  title: Localized;
  eyebrow: Localized;
  description: Localized;
  repositoryUrl: string;
  recipes: {
    id: string;
    title: Localized;
    description: Localized;
    details: Localized;
    keywords: Localized;
    image?: EmbeddedImage;
  }[];
}
export function parseIndex(value: unknown): IndexData {
  const v = object(value, "index", [
    "schemaVersion",
    "defaultLocale",
    "locales",
    "title",
    "eyebrow",
    "description",
    "repositoryUrl",
    "recipes",
  ]);
  if (v.schemaVersion !== 1) throw new Error("index.schemaVersion: expected 1");
  const locales: IndexData["locales"] = {};
  for (const [locale, raw] of Object.entries(object(v.locales, "locales"))) {
    if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(locale))
      throw new Error(`Invalid locale: ${locale}`);
    const config = object(raw, `locales.${locale}`, ["dir", "ui"]);
    const labels = object(config.ui, `locales.${locale}.ui`, UI_KEYS);
    const ui = Object.fromEntries(
      UI_KEYS.map((key) => [
        key,
        string(labels[key], `locales.${locale}.ui.${key}`),
      ]),
    );
    if (
      !ui.resultsCount?.includes("{count}") ||
      !ui.resultsCount.includes("{total}")
    )
      throw new Error("resultsCount must contain {count} and {total}");
    locales[locale] = {
      dir: choice(config.dir, `locales.${locale}.dir`, ["rtl", "ltr"]),
      ui,
    };
  }
  const defaultLocale = string(v.defaultLocale, "defaultLocale");
  if (!Object.hasOwn(locales, defaultLocale))
    throw new Error("defaultLocale must name a declared locale");
  function localized(raw: unknown, path: string): Localized {
    const values = object(raw, path, Object.keys(locales));
    return Object.fromEntries(
      Object.keys(locales).map((locale) => [
        locale,
        string(values[locale], `${path}.${locale}`),
      ]),
    );
  }
  const recipes = array(v.recipes, "recipes", (raw, path) => {
    const recipe = object(raw, path, [
      "id",
      "title",
      "description",
      "details",
      "keywords",
      "image",
    ]);
    return {
      id: id(recipe.id, `${path}.id`),
      title: localized(recipe.title, `${path}.title`),
      description: localized(recipe.description, `${path}.description`),
      details: localized(recipe.details, `${path}.details`),
      keywords: localized(recipe.keywords, `${path}.keywords`),
      image:
        recipe.image === undefined
          ? undefined
          : readEmbeddedImage(
              recipe.image,
              `${path}.image`,
              Object.keys(locales),
            ),
    };
  });
  if (new Set(recipes.map((recipe) => recipe.id)).size !== recipes.length)
    throw new Error("recipes: duplicate identifiers");
  return {
    schemaVersion: 1,
    defaultLocale,
    locales,
    title: localized(v.title, "title"),
    eyebrow: localized(v.eyebrow, "eyebrow"),
    description: localized(v.description, "description"),
    repositoryUrl: url(v.repositoryUrl, "repositoryUrl"),
    recipes,
  };
}
export function extractIndex(html: string): IndexData {
  let value: unknown;
  const script = recipeDataScript(html, "index-data");
  try {
    value = JSON.parse(script.json);
  } catch {
    throw new Error("index-data: invalid JSON");
  }
  return parseIndex(value);
}
