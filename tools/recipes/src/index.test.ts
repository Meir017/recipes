import { expect, test } from "bun:test";
import {
  extractIndex,
  parseIndex,
  renderIndex,
  type IndexData,
} from "./index.ts";
import { filterIndex } from "./index-interactions.ts";
import { recipeDataScript } from "./data.ts";

const template = await Bun.file(
  new URL("../assets/index-template.html", import.meta.url),
).text();
const html = await Bun.file(
  new URL("../../../index.html", import.meta.url),
).text();
function fixture(): IndexData {
  return structuredClone(extractIndex(html));
}

test("index JSON generates static navigation and cards, escaping untrusted text", () => {
  const data = fixture();
  data.title.he = '</script><img src=x onerror="bad()"> $&';
  const rendered = renderIndex(data, template);
  expect(rendered).not.toContain("<img src=x");
  expect(recipeDataScript(rendered, "index-data").json).toContain(
    "\\u003c/script\\u003e",
  );
  expect(extractIndex(rendered).title.he).toBe(data.title.he);
  expect(rendered.match(/class="recipe-card"/g)).toHaveLength(
    data.recipes.length,
  );
  expect(rendered).toContain('<nav aria-label="ניווט מהיר">');
  expect(rendered).toContain('role="search"');
  expect(rendered).toContain("data-interactive hidden");
  expect(rendered).toContain('<bdi dir="ltr">25–30</bdi>');
  expect(renderIndex(extractIndex(rendered), template)).toBe(rendered);
});
test("index filters titles, descriptions, ingredients and slugs using all query terms", () => {
  const rows: [string, string, string, string][] = [
    ["mushroom-cannelloni", "קנלוני פטריות", "גבינות", "ריקוטה"],
    ["rice", "אורז פטריות", "בתבנית", "ערמונים"],
    ["gluten-free-cookies", "עוגיות", "בוטנים", "וניל"],
    ["gluten-free-brownies", "בראוניז צ'יפס", "קמח", "קמח שקדים"],
  ];
  const data = {
    recipes: rows.map(([id, title, description, keywords]) => ({
      id,
      title: { he: title },
      description: { he: description },
      details: { he: "25–30 דקות" },
      keywords: { he: keywords },
    })),
  };
  expect(filterIndex(data.recipes, "he", " פִּטְרִיּוֹת ")).toEqual([
    "mushroom-cannelloni",
    "rice",
  ]);
  expect(filterIndex(data.recipes, "he", "פטריות ריקוטה")).toEqual([
    "mushroom-cannelloni",
  ]);
  expect(filterIndex(data.recipes, "he", "GLUTEN FREE")).toEqual([
    "gluten-free-cookies",
    "gluten-free-brownies",
  ]);
  expect(filterIndex(data.recipes, "he", "צ׳יפס")).toContain(
    "gluten-free-brownies",
  );
  expect(filterIndex(data.recipes, "he", "ginger")).toEqual([]);
  expect(filterIndex(data.recipes, "he", "<script>")).toEqual([]);
  expect(filterIndex(data.recipes, "he", "   ")).toHaveLength(
    data.recipes.length,
  );
  expect(filterIndex(data.recipes, "he", "פטריות בוטנים")).toEqual([]);
  expect(() => filterIndex(data.recipes, "fr", "test")).toThrow(
    "Missing index translation",
  );
});
test("index validates references, locales and schema before rendering", () => {
  const data = fixture();
  const first = data.recipes[0];
  if (!first) throw new Error("Missing fixture recipe");
  data.recipes.push(first);
  expect(() => parseIndex(data)).toThrow("duplicate");
  data.recipes.pop();
  first.id = "../bad";
  expect(() => parseIndex(data)).toThrow("identifier");
  first.id = "valid";
  data.repositoryUrl = "javascript:alert(1)";
  expect(() => parseIndex(data)).toThrow("HTTP(S)");
  data.repositoryUrl = "https://example.com";
  data.locales.en = { dir: "ltr", ui: { ...data.locales.he?.ui } };
  expect(() => parseIndex(data)).toThrow("title.en");
  expect(() => parseIndex({ ...fixture(), extra: true })).toThrow(
    "unknown field",
  );
  expect(() =>
    extractIndex(html + recipeDataScript(html, "index-data").whole),
  ).toThrow("exactly one");
  expect(() => renderIndex(fixture(), template, "fr")).toThrow(
    "Unsupported locale",
  );
});
test("index selects a complete author-supplied locale without language fallback", () => {
  const data = fixture();
  const labels = data.locales.he?.ui;
  if (!labels) throw new Error("Missing fixture UI");
  data.locales.en = {
    dir: "ltr",
    ui: Object.fromEntries(
      Object.entries(labels).map(([key, label]) => [key, `English ${label}`]),
    ),
  };
  for (const value of [
    data.title,
    data.description,
    data.eyebrow,
    ...data.recipes.flatMap((recipe) => [
      recipe.title,
      recipe.description,
      recipe.details,
      recipe.keywords,
    ]),
  ])
    value.en = `English ${value.he}`;
  data.title.en = "English catalog";
  const html = renderIndex(data, template, "en");
  expect(html).toContain('<html lang="en" dir="ltr">');
  expect(html).toContain("<h1>English catalog</h1>");
  expect(html).not.toContain("<bdi");
  expect(extractIndex(html).defaultLocale).toBe("he");
});
