import { renderIndex } from "./rendering.ts";
import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { extractIndex, parseIndex, type IndexData } from "../src/index.ts";
import { filterIndex } from "../src/index-interactions.ts";
import { initializeTheme } from "../src/theme.ts";
import { recipeDataScript } from "../src/data.ts";

const template = await readFile(
  new URL("../assets/index-template.html", import.meta.url),
  "utf8",
);
const html = await readFile(
  new URL("../../../index.html", import.meta.url),
  "utf8",
);
function fixture(): IndexData {
  return structuredClone(extractIndex(html));
}

test("index JSON generates static navigation and cards, escaping untrusted text", async () => {
  const data = fixture();
  data.title.he = '</script><img src=x onerror="bad()"> $&';
  const rendered = await renderIndex(data, template);
  expect(rendered).not.toContain("<img src=x");
  expect(recipeDataScript(rendered, "index-data").json).toContain(
    "\\u003c/script\\u003e",
  );
  expect(extractIndex(rendered).title.he).toBe(data.title.he);
  expect(rendered.match(/class="recipe-card(?: has-image)?"/g)).toHaveLength(
    data.recipes.length,
  );
  expect(rendered).toContain('<nav aria-label="ניווט מהיר">');
  expect(rendered).toContain('role="search"');
  expect(rendered).toContain("data-interactive hidden");
  expect(rendered).toContain('<bdi dir="ltr">25–30</bdi>');
  expect(await renderIndex(extractIndex(rendered), template)).toBe(rendered);
});
test("index filters titles, descriptions, ingredients and slugs using all query terms", async () => {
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
test("theme follows the system until toggled, then preserves the explicit page choice", async () => {
  const root: Pick<HTMLElement, "dataset"> = { dataset: {} };
  const attributes = new Map<string, string>();
  const button = Object.assign(new EventTarget(), {
    hidden: true,
    setAttribute: (name: string, value: string) => {
      attributes.set(name, value);
    },
  });
  const preference = Object.assign(new EventTarget(), { matches: true });
  initializeTheme(root, button, preference);
  expect(button.hidden).toBe(false);
  expect(root.dataset.theme).toBe("dark");
  expect(attributes.get("aria-pressed")).toBe("true");
  preference.matches = false;
  preference.dispatchEvent(new Event("change"));
  expect(root.dataset.theme).toBe("light");
  expect(attributes.get("aria-pressed")).toBe("false");
  button.dispatchEvent(new Event("click"));
  expect(root.dataset.theme).toBe("dark");
  expect(attributes.get("aria-pressed")).toBe("true");
  preference.dispatchEvent(new Event("change"));
  expect(root.dataset.theme).toBe("dark");
  button.dispatchEvent(new Event("click"));
  expect(root.dataset.theme).toBe("light");
  expect(attributes.get("aria-pressed")).toBe("false");
  preference.matches = true;
  preference.dispatchEvent(new Event("change"));
  expect(root.dataset.theme).toBe("light");
});
test("theme toggle has a localized stable name, decorative icons and no inert no-script control", async () => {
  const data = fixture();
  const rendered = await renderIndex(data, template);
  expect(rendered).toContain(
    'aria-label="מצב כהה" title="מצב כהה" aria-pressed="false" data-interactive hidden',
  );
  expect(rendered).toContain(
    'class="moon-icon" aria-hidden="true" focusable="false"',
  );
  expect(rendered).toContain(
    'class="sun-icon" aria-hidden="true" focusable="false"',
  );
  if (!data.locales.he) throw new Error("Missing fixture locale");
  delete data.locales.he.ui.darkMode;
  expect(() => parseIndex(data)).toThrow("ui.darkMode");
});
test("index embeds credited photos in cards and decorative menu thumbnails, with text-only support", async () => {
  const data = fixture();
  const first = data.recipes[0];
  if (!first?.image) throw new Error("Missing fixture image");
  data.recipes = [first];
  first.image.alt.he = 'Dish "photo" <test>';
  first.image.credit = { he: "Photo credit <test>" };
  const rendered = await renderIndex(data, template);
  expect(rendered).toContain('class="recipe-card has-image"');
  expect(rendered).toContain('alt="Dish &quot;photo&quot; <test>"');
  expect(rendered).toContain('alt="" loading="lazy" decoding="async"');
  expect(rendered).toContain(
    "<figcaption>Photo credit &lt;test&gt;</figcaption>",
  );
  expect(rendered.match(/<img /g)).toHaveLength(2);
  expect(rendered).toContain(
    `width="${first.image.width}" height="${first.image.height}"`,
  );
  expect(await renderIndex(extractIndex(rendered), template)).toBe(rendered);
  delete first.image;
  const textOnly = await renderIndex(data, template);
  expect(textOnly).not.toContain("<img ");
  expect(textOnly).not.toContain("<figure");
  expect(textOnly).toContain('class="recipe-card"');
});
test("index rejects external images, invalid dimensions, and missing image translations", async () => {
  const data = fixture();
  const first = data.recipes[0];
  if (!first?.image) throw new Error("Missing fixture image");
  const original = first.image.src;
  first.image.src = "https://example.com/photo.jpg";
  expect(() => parseIndex(data)).toThrow("embedded base64 image");
  first.image.src = original;
  first.image.width = 0;
  expect(() => parseIndex(data)).toThrow("image.width");
  first.image.width = 480;
  first.image.alt = {};
  expect(() => parseIndex(data)).toThrow("image.alt.he");
});
test("index validates references, locales and schema before rendering", async () => {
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
test("index selects a complete author-supplied locale without language fallback", async () => {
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
      ...(recipe.image
        ? [
            recipe.image.alt,
            ...(recipe.image.credit ? [recipe.image.credit] : []),
          ]
        : []),
    ]),
  ])
    value.en = `English ${value.he}`;
  data.title.en = "English catalog";
  const html = await renderIndex(data, template, "en");
  expect(html).toContain('<html lang="en" dir="ltr">');
  expect(html).toContain("<h1>English catalog</h1>");
  expect(html).not.toContain("<bdi");
  expect(extractIndex(html).defaultLocale).toBe("he");
});
