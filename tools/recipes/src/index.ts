import {
  array,
  choice,
  id,
  object,
  recipeDataScript,
  readEmbeddedImage,
  string,
  text,
  url,
} from "./data.ts";
import { escapeHtml, richText, serializeRecipe } from "./render.ts";
import {
  indexInteractions,
  filterIndex,
  initializeIndexTheme,
} from "./index-interactions.ts";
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
export function renderIndex(
  value: unknown,
  template: string,
  locale?: string,
): string {
  const data = parseIndex(value);
  locale ??= data.defaultLocale;
  const selectedLocale = locale;
  const config = Object.hasOwn(data.locales, locale)
    ? data.locales[locale]
    : undefined;
  if (!config) throw new Error(`Unsupported locale: ${locale}`);
  const e = escapeHtml;
  const t = (value: Localized) => richText(text(value, locale), config.dir);
  function ui(key: (typeof UI_KEYS)[number]) {
    return string(config?.ui[key], `ui.${key}`);
  }
  const href = (recipe: IndexData["recipes"][number]) => `${recipe.id}.html`;
  function image(recipe: IndexData["recipes"][number], navigation = false) {
    const photo = recipe.image;
    if (!photo) return "";
    const img = `<img class="${navigation ? "navigation-image" : "recipe-image"}" src="${e(photo.src)}" width="${photo.width}" height="${photo.height}" alt="${navigation ? "" : e(text(photo.alt, selectedLocale))}" loading="lazy" decoding="async">`;
    return navigation
      ? img
      : `<figure class="recipe-photo">${img}${photo.credit ? `<figcaption>${t(photo.credit)}</figcaption>` : ""}</figure>`;
  }
  const count = ui("resultsCount")
    .replaceAll("{count}", String(data.recipes.length))
    .replaceAll("{total}", String(data.recipes.length));
  const content = `<a class="skip-link" href="#recipes">${e(ui("skip"))}</a>
    <header class="page-header"><div class="header-top"><p class="eyebrow">${t(data.eyebrow)}</p>
      <button class="theme-toggle" id="theme-toggle" type="button" aria-label="${e(ui("darkMode"))}" title="${e(ui("darkMode"))}" aria-pressed="false" data-interactive hidden>
        <svg class="moon-icon" aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24"><path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/></svg>
        <svg class="sun-icon" aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>
      </button></div><h1>${t(data.title)}</h1><p class="intro">${t(data.description)}</p>
      <div class="search-panel" role="search" aria-label="${e(ui("search"))}" data-interactive hidden>
        <label for="recipe-search">${e(ui("search"))}</label>
        <div class="search-controls"><input id="recipe-search" type="search" placeholder="${e(ui("searchPlaceholder"))}" aria-describedby="search-help" aria-controls="recipe-list recipe-navigation" autocomplete="off" spellcheck="false"><button id="clear-search" type="button" disabled>${e(ui("clear"))}</button></div>
        <p id="search-help">${e(ui("searchHelp"))}</p>
      </div>
      <noscript><p class="no-script">${e(ui("noScript"))}</p></noscript>
    </header>
    <div class="layout"><aside class="sidebar"><details id="navigation-disclosure" open><summary>${e(ui("navigation"))}</summary>
      <nav aria-label="${e(ui("navigation"))}"><ul id="recipe-navigation">${data.recipes.map((recipe) => `<li data-recipe="${recipe.id}"><a href="${e(href(recipe))}">${image(recipe, true)}<span>${t(recipe.title)}</span></a></li>`).join("")}</ul></nav>
    </details></aside>
    <main id="recipes" tabindex="-1" aria-labelledby="recipes-title"><h2 class="visually-hidden" id="recipes-title">${e(ui("recipes"))}</h2>
      <p class="results-count" id="results-count" role="status" aria-live="polite" aria-atomic="true">${e(count)}</p>
      <ul class="recipe-list" id="recipe-list">${data.recipes.map((recipe) => `<li data-recipe="${recipe.id}"><a class="recipe-card${recipe.image ? " has-image" : ""}" href="${e(href(recipe))}">${image(recipe)}<div class="recipe-summary"><h3>${t(recipe.title)}</h3><p>${t(recipe.description)}</p><p class="details">${t(recipe.details)}</p><span class="cta">${e(ui("openRecipe"))} <span aria-hidden="true">${config.dir === "rtl" ? "←" : "→"}</span></span></div></a></li>`).join("")}</ul>
      <p class="empty-state" id="no-results"${data.recipes.length ? " hidden" : ""}>${e(ui("noResults"))}</p>
    </main></div>
    <footer><a href="${e(data.repositoryUrl)}">${e(ui("project"))}</a></footer>`;
  const replacements = {
    LANG: e(locale),
    DIR: config.dir,
    TITLE: e(text(data.title, locale)),
    DESCRIPTION: e(text(data.description, locale)),
    CONTENT: content,
    DATA: `<script type="application/json" id="index-data">\n${serializeRecipe(data)}\n</script>`,
    INTERACTIONS: `(${indexInteractions.toString()})(JSON.parse(document.getElementById("index-data").textContent), ${filterIndex.toString()}, ${initializeIndexTheme.toString()});`,
  };
  let output = template.replace(/\r\n/g, "\n");
  for (const [key, replacement] of Object.entries(replacements)) {
    const token = `{{${key}}}`;
    if (output.split(token).length !== 2)
      throw new Error(`Index template must contain ${token} exactly once`);
    output = output.replace(token, () => replacement);
  }
  if (output.includes("{{"))
    throw new Error("Index contains unfilled placeholders");
  return output.replace(/^[ \t]+$/gm, "");
}
