import { describe, expect, test } from "bun:test";
import { extractRecipe, parseRecipe, recipeDataScript } from "./data.ts";
import { calculateCosts } from "./cost.ts";
import { renderRecipe } from "./render.ts";
import { UI_KEYS, type RecipeData } from "./types.ts";

const template = await Bun.file(
  new URL(
    "../../../.github/skills/create-recipe/assets/recipe-template.html",
    import.meta.url,
  ),
).text();
const referenceTemplate = await Bun.file(
  new URL("../../../docs/recipe-template.html", import.meta.url),
).text();
const mushroomHtml = await Bun.file(
  new URL("../../../mushroom-cannelloni.html", import.meta.url),
).text();
function fixture(): RecipeData {
  return {
    schemaVersion: 1,
    id: "fixture",
    defaultLocale: "he",
    locales: {
      he: {
        dir: "rtl",
        ui: {
          ...Object.fromEntries(UI_KEYS.map((key) => [key, key])),
          offerLabel: "{store} {product}",
          partialIntro: "{count} items on {date}",
          consumedCost: "{quantity} costs {price}",
        },
      },
    },
    title: { he: "Test recipe" },
    description: { he: "Synthetic fixture" },
    source: { url: "https://example.com/recipe" },
    gallery: [],
    facts: [],
    ingredientGroups: [
      {
        id: "filling",
        items: [
          {
            id: "cheese",
            text: { he: "1 1/2 cups, 2–3 pieces" },
            offerIds: [],
          },
        ],
      },
    ],
    steps: [
      {
        id: "mix",
        text: { he: "Mix in a 20×30 pan" },
        timing: { min: 2, max: 3, estimated: true },
      },
    ],
  };
}
function mushroom() {
  return extractRecipe(mushroomHtml);
}

describe("static JSON authoring", () => {
  test("escapes untrusted content, script terminators and replacement metacharacters", () => {
    const data = fixture();
    data.title.he = '</script><img src=x onerror="alert(1)"> $&';
    const html = renderRecipe(data, template);
    expect(html).toContain("&lt;/script&gt;&lt;img");
    expect(html).not.toContain("<img src=x");
    expect(recipeDataScript(html).json).toContain("\\u003c/script\\u003e");
    expect(extractRecipe(html).title.he).toBe(data.title.he);
    expect(html.match(/<script\b/g)?.length).toBe(2);
  });
  test("generates static text, accessible controls and RTL-safe numeric sequences", () => {
    expect(template).toBe(referenceTemplate);
    const html = renderRecipe(fixture(), template);
    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain('<bdi dir="ltr">1 1/2</bdi>');
    expect(html).toContain('<bdi dir="ltr">2–3</bdi>');
    expect(html).toContain('<bdi dir="ltr">20×30</bdi>');
    expect(html).toContain('id="recipe"');
    expect(html).toContain('role="status"');
    expect(html).not.toContain('id="gallery-title"');
    expect(html).not.toContain('id="video-title"');
    expect(html).not.toContain('id="store-popover"');
    expect(html).not.toContain('id="show-prices"');
    expect(html).not.toContain("{{");
    expect(html).not.toMatch(/[ \t]+$/m);
  });
  test("selects a complete second locale, with no silent language fallback", () => {
    const data = fixture();
    data.locales.en = {
      dir: "ltr",
      ui: Object.fromEntries(UI_KEYS.map((key) => [key, `English ${key}`])),
    };
    data.title.en = "English title";
    data.description.en = "English description";
    const ingredient = data.ingredientGroups[0]?.items[0];
    const step = data.steps[0];
    if (!ingredient || !step) throw new Error("Missing fixture content");
    ingredient.text.en = "English ingredient";
    step.text.en = "English step";
    const html = renderRecipe(data, template, "en");
    expect(html).toContain('<html lang="en" dir="ltr">');
    expect(html).toContain('<h1 id="recipe-title">English title</h1>');
    expect(html).toContain("English ingredients");
    expect(html).not.toContain('dir="ltr">1 1/2</bdi>');
    expect(() => renderRecipe(data, template, "fr")).toThrow(
      "Unsupported locale",
    );
    expect(() => renderRecipe(data, template, "constructor")).toThrow(
      "Unsupported locale",
    );
    delete data.title.en;
    expect(() => renderRecipe(data, template, "en")).toThrow("title.en");
  });
  test("rejects malformed, ambiguous or incomplete authoring input", () => {
    expect(() =>
      extractRecipe(
        '<script id="recipe-data" type="application/json">oops</script>',
      ),
    ).toThrow("invalid JSON");
    const html = renderRecipe(fixture(), template);
    const script = recipeDataScript(html).whole;
    expect(() => extractRecipe(html + script)).toThrow("exactly one");
    expect(() =>
      extractRecipe(
        '<script data-id="recipe-data" type="application/json">{}</script>',
      ),
    ).toThrow("exactly one");
    expect(
      extractRecipe(
        html.replace(
          'type="application/json" id="recipe-data"',
          "id='recipe-data' type='application/json'",
        ),
      ).id,
    ).toBe("fixture");
    expect(() => extractRecipe(template)).toThrow("placeholders");
    expect(() => parseRecipe({ ...fixture(), extra: true })).toThrow(
      "unknown field",
    );
    const data = fixture();
    data.ingredientGroups[0]?.items.push({
      id: "cheese",
      text: { he: "Duplicate" },
      offerIds: [],
    });
    expect(() => parseRecipe(data)).toThrow("duplicate");
    data.title.he = "{{UNFINISHED}}";
    expect(() => parseRecipe(data)).toThrow("placeholders");
  });
  test("renders optional media and source attribution only when provided", () => {
    const data = fixture();
    const image = mushroom().hero;
    if (!image) throw new Error("Missing verified source photo");
    data.hero = image;
    data.gallery = [image];
    data.source.author = { he: "Fixture author" };
    data.source.archive = {
      url: "https://example.com/archive",
      label: { he: "Archive" },
    };
    data.video = {
      label: { he: "Fixture video" },
      sourceUrl: "https://example.com/video",
    };
    const html = renderRecipe(data, template);
    expect(html).toContain('id="gallery-title"');
    expect(html).toContain('id="video-title"');
    expect(html).toContain('href="https://example.com/video"');
    expect(html).toContain("Fixture author");
    expect(html).toContain(">Archive</a>");
    expect(html).not.toContain("<video ");
    data.hero.src = "https://example.com/photo.jpg";
    expect(() => renderRecipe(data, template)).toThrow("embedded base64 image");
  });
  test("provides an initially off native price switch only for recipes with offers", () => {
    const data = mushroom();
    const ui = data.locales.he?.ui;
    if (!ui) throw new Error("Missing fixture UI");
    ui.showPrices = "Show prices";
    const html = renderRecipe(data, template);
    expect(html).toContain(
      '<input type="checkbox" role="switch" id="show-prices">',
    );
    expect(html).toContain('aria-hidden="true"></span>Show prices</label>');
    expect(html).toContain('class="recipe-cost shopping-only"');
    expect(html).toContain('class="ingredient-offers shopping-only"');
    expect(html).toContain('id="method-title"');
  });
  test("preserves grouped methods, exact compound timings, notes and source references", () => {
    const data = fixture();
    data.byline = { he: "Original byline" };
    data.introNotes = [
      { he: "Demo amounts differ from shopping list amounts." },
    ];
    data.notes = [
      {
        id: "storage",
        title: { he: "Storage & source notes" },
        paragraphs: [
          { he: "An ingredient's missing instruction remains unknown." },
        ],
        items: [{ he: "Freeze in a sealed container." }],
      },
    ];
    data.source.label = { he: "Original linked attribution" };
    data.source.note = { he: "Adapted from a cookbook." };
    data.source.references = [
      { url: "https://example.com/book", label: { he: "Cookbook" } },
    ];
    const step = data.steps[0];
    if (!step) throw new Error("Missing fixture step");
    step.section = { he: "First variation" };
    step.timing = {
      label: {
        he: "Estimated: 5 minutes + optional soak of at least 30 minutes",
      },
      estimated: true,
    };
    const html = renderRecipe(data, template);
    expect(extractRecipe(html)).toEqual(parseRecipe(data));
    expect(html).toContain('<h3 class="step-section">First variation</h3>');
    expect(html).toContain("optional soak of at least 30 minutes");
    expect(html).toContain('aria-labelledby="note-storage"');
    expect(html).toContain("<li>Freeze in a sealed container.</li>");
    expect(html).toContain(
      ">Original linked attribution</a>. Adapted from a cookbook.",
    );
    expect(html).toContain('href="https://example.com/book">Cookbook</a>');
    expect(html).not.toContain("undefined");
    step.timing = { estimated: true };
    expect(() => parseRecipe(data)).toThrow(
      "numeric range or an exact localized minutes label",
    );
    step.timing = { min: 2, label: { he: "Two minutes" }, estimated: true };
    expect(() => parseRecipe(data)).toThrow("timing.max");
    step.timing = { min: 2, max: 3, estimated: true };
    const note = data.notes[0];
    if (!note) throw new Error("Missing fixture note");
    data.notes.push(note);
    expect(() => parseRecipe(data)).toThrow("duplicate");
  });
  test("keeps lengthy offer notes behind a localized accessible disclosure", () => {
    const data = mushroom();
    const ui = data.locales.he?.ui;
    if (!ui) throw new Error("Missing fixture UI");
    ui.offerMoreDetails = "More product details";
    ui.viewProductShort = "View product";
    const html = renderRecipe(data, template);
    expect(html).toContain(
      'aria-controls="offer-extra">More product details</button>',
    );
    expect(html).toContain('<div class="offer-extra" id="offer-extra" hidden>');
    expect(html).toMatch(
      /id="offer-extra" hidden>[\s\S]*?id="offer-detail"[\s\S]*?id="offer-consumption"[\s\S]*?id="offer-updated"/,
    );
    expect(html).toContain(
      'aria-label="לצפייה במוצר בחנות — אינטרנט, לשונית חדשה">View product',
    );
  });
  test("regenerates deterministically and preserves verified mushroom content", () => {
    const data = mushroom();
    const html = renderRecipe(data, template);
    expect(renderRecipe(extractRecipe(html), template)).toBe(html);
    expect(renderRecipe(data, template.replace(/\r?\n/g, "\r\n"))).toBe(html);
    expect(data.ingredientGroups.flatMap((group) => group.items)).toHaveLength(
      19,
    );
    expect(data.steps).toHaveLength(8);
    expect(html.match(/class="store-button /g)).toHaveLength(22);
    expect(html).toContain('data-agorot="3543"');
    expect(html).toContain('data-agorot="4846"');
    expect(html).not.toContain('id="shopping-offers"');
  });
});

describe("verified partial consumption costs", () => {
  test("rounds each line and keeps mutually exclusive cheeses separate", () => {
    const costs = calculateCosts(mushroom());
    expect(costs.map((variant) => variant.total)).toEqual([3543, 4846]);
    expect(costs[0]?.lines.map((line) => line.amount)).toEqual([
      587, 2211, 745,
    ]);
    const data = mushroom();
    const variant = data.shopping?.cost?.variants[0];
    if (!variant) throw new Error("Missing fixture variant");
    variant.id = "title";
    const html = renderRecipe(data, template);
    expect(html.match(/id="cost-title"/g)).toHaveLength(1);
    expect(html).toContain('id="cost-total-title"');
  });
  test("rejects missing prices, incompatible units and conditional prices; preserves zero", () => {
    for (const change of ["price", "unit", "conditional"] as const) {
      const data = mushroom();
      const offer = data.shopping?.offers.parmesan;
      if (!offer?.quantity) throw new Error("Missing fixture offer");
      if (change === "price") offer.priceAgorot = null;
      if (change === "unit") offer.quantity.unit = "ml";
      if (change === "conditional") offer.priceKind = "conditional";
      expect(() => renderRecipe(data, template)).toThrow("verified compatible");
    }
    const data = mushroom();
    const offer = data.shopping?.offers.parmesan;
    if (!offer) throw new Error("Missing fixture offer");
    offer.priceAgorot = 0;
    expect(calculateCosts(data)[0]?.total).toBe(1332);
    offer.priceAgorot = -1;
    expect(() => parseRecipe(data)).toThrow("nonnegative integer");
  });
  test("rejects invented links, broken references, duplicate alternatives and unequal coverage", () => {
    const data = mushroom();
    const shopping = data.shopping;
    const cost = shopping?.cost;
    const first = cost?.variants[0];
    const second = cost?.variants[1];
    const parmesan = shopping?.offers.parmesan;
    if (!first || !second || !parmesan)
      throw new Error("Missing fixture costs");
    first.lines.push({ ingredientId: "filling-cheese", offerId: "ricotta" });
    expect(() => renderRecipe(data, template)).toThrow("distinct ingredient");
    first.lines.pop();
    second.lines.pop();
    expect(() => renderRecipe(data, template)).toThrow("same ingredients");
    second.lines.push({ ingredientId: "tomatoes", offerId: "tomatoes" });
    first.lines[0] = { ingredientId: "filling-cheese", offerId: "tomatoes" };
    expect(() => renderRecipe(data, template)).toThrow("does not belong");
    parmesan.url = "https://example.com/fake";
    expect(() => parseRecipe(data)).toThrow("store origin");
    parmesan.url = "javascript:alert(1)";
    expect(() => parseRecipe(data)).toThrow("HTTP(S)");
  });
});
