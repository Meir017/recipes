import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import { extractRecipe, parseRecipe, recipeDataScript } from "../src/data.ts";
import { calculateCosts } from "../src/cost.ts";
import { renderRecipe } from "./rendering.ts";
import {
  NATIVE_STEP_VIDEO_UI_KEYS,
  STEP_VIDEO_UI_KEYS,
  UI_KEYS,
  type RecipeData,
} from "../src/types.ts";
import { videoTimestamp, youtubeClipUrls } from "../src/step-video.ts";

const template = await readFile(
  new URL(
    "../../../.github/skills/create-recipe/assets/recipe-template.html",
    import.meta.url,
  ),
  "utf8",
);
const referenceTemplate = await readFile(
  new URL("../../../docs/recipe-template.html", import.meta.url),
  "utf8",
);
const mushroomHtml = await readFile(
  new URL("../../../mushroom-cannelloni.html", import.meta.url),
  "utf8",
);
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
function videoFixture() {
  const data = fixture();
  const ui = data.locales.he?.ui;
  const step = data.steps[0];
  if (!ui || !step) throw new Error("Missing fixture content");
  Object.assign(
    ui,
    Object.fromEntries(STEP_VIDEO_UI_KEYS.map((key) => [key, key])),
  );
  ui.stepVideo = "Step {step}: {range} (YouTube, internet required)";
  ui.stepVideoFallback = "Player unavailable? Open YouTube (no end limit)";
  data.video = {
    label: { he: "Video" },
    sourceUrl: "https://youtu.be/KCA7EBy1RAw",
    youtube: { id: "KCA7EBy1RAw", durationSeconds: 100 },
  };
  step.videoRange = {
    startSeconds: 0,
    endSeconds: 25,
    evidence: { he: "Caption cues 0:00–0:25: mixing." },
  };
  return data;
}

function nativeFixture() {
  const data = videoFixture();
  if (!data.video || !data.steps[0]) throw new Error("Missing fixture video");
  delete data.video.youtube;
  data.video.sourceUrl = "https://www.instagram.com/reel/DfQDfeYRf1l/";
  data.video.native = { durationSeconds: 47.207 };
  Object.assign(data.locales.he?.ui ?? {}, {
    nativeStepVideo: "Step {step}: source {range}",
    nativeStepVideoFallback: "Original reel (internet)",
  });
  data.steps[0].videoClip = {
    src: "data:video/mp4;base64,Y2xpcA==",
    poster: "data:image/jpeg;base64,cG9zdGVy",
    durationSeconds: 25,
    note: { he: "The result is shown, not the garnishing action." },
  };
  return data;
}

describe("native step clips", () => {
  test("renders actual offline players with original time ranges, notes and honest source links", async () => {
    const data = nativeFixture();
    const clip = data.steps[0]?.videoClip;
    if (!clip) throw new Error("Missing fixture clip");
    clip.captions = {
      src: "data:text/vtt;base64,V0VCVlRU",
      language: "he",
      label: { he: 'כתוביות "מקור" & קטע' },
    };
    const html = await renderRecipe(data, template);
    expect(html.match(/<video\b/g)).toHaveLength(1);
    expect(html).not.toContain("<iframe");
    expect(html).toContain('class="step-with-video"');
    expect(html).toContain('<bdi dir="ltr">0:00–0:25</bdi>');
    expect(html).toContain('aria-label="Step 1: source \u20660:00–0:25\u2069"');
    expect(html).toContain(
      '<source src="data:video/mp4;base64,Y2xpcA==" type="video/mp4">',
    );
    expect(html).toContain("Original reel (internet)");
    expect(html).toContain(
      'kind="captions" src="data:text/vtt;base64,V0VCVlRU" srclang="he" label="כתוביות &quot;מקור&quot; &amp; קטע" default',
    );
    expect(html).toContain('class="step-clip-note"');
    expect(html).not.toContain("?t=");
    expect(extractRecipe(html).steps[0]?.timing).toEqual(data.steps[0]?.timing);
    expect(await renderRecipe(extractRecipe(html), template)).toBe(html);
  });
  test("requires complete native mappings, playable embedded clips and source-duration bounds", async () => {
    const data = nativeFixture();
    const step = data.steps[0];
    if (!step?.videoClip || !data.video?.native)
      throw new Error("Missing fixture clip");
    const clip = step.videoClip;
    delete step.videoClip;
    expect(() => parseRecipe(data)).toThrow("required for every native step");
    step.videoClip = clip;
    clip.durationSeconds = 24;
    expect(() => parseRecipe(data)).toThrow("must match the source range");
    clip.durationSeconds = 25;
    clip.src = "https://example.com/video.mp4";
    expect(() => parseRecipe(data)).toThrow("embedded base64 video");
    clip.src = "data:video/mp4;base64,Y2xpcA==";
    data.video.native.durationSeconds = 24;
    expect(() => parseRecipe(data)).toThrow("range exceeds");
    data.video.native.durationSeconds = 47.207;
    data.video.youtube = { id: "KCA7EBy1RAw", durationSeconds: 100 };
    expect(() => parseRecipe(data)).toThrow("choose either");
    delete data.video.youtube;
    for (const key of NATIVE_STEP_VIDEO_UI_KEYS) {
      const ui = data.locales.he?.ui;
      if (!ui) throw new Error("Missing fixture UI");
      const label = ui[key];
      delete ui[key];
      expect(() => parseRecipe(data)).toThrow(`ui.${key}`);
      if (label) ui[key] = label;
    }
    delete data.video.native;
    expect(() => parseRecipe(data)).toThrow(
      "requires video.youtube or video.native",
    );
  });
});

describe("step video clips", () => {
  test("embeds each step's bounded video beside its text without JavaScript or changing cooking timings", async () => {
    const data = videoFixture();
    data.steps.push({
      id: "bake",
      text: { he: "Bake the mixture" },
      timing: { min: 20, max: 20, estimated: false },
      videoRange: {
        startSeconds: 30,
        endSeconds: 50,
        evidence: { he: "Caption cues 0:30–0:50: baking." },
      },
    });
    const timing = structuredClone(data.steps[0]?.timing);
    const html = await renderRecipe(data, template);
    expect(html.match(/<iframe\b/g)).toHaveLength(2);
    expect(html.match(/class="step-with-video"/g)).toHaveLength(2);
    expect(html).toContain(
      'title="Step 1: \u20660:00–0:25\u2069 (YouTube, internet required)" loading="lazy"',
    );
    expect(html).toContain('<bdi dir="ltr">0:00–0:25</bdi>');
    expect(html).toContain(
      'href="https://www.youtube.com/watch?v=KCA7EBy1RAw&amp;t=0s"',
    );
    expect(html).toContain(
      "youtube-nocookie.com/embed/KCA7EBy1RAw?start=0&amp;end=25&amp;autoplay=0",
    );
    expect(html).toContain(
      "youtube-nocookie.com/embed/KCA7EBy1RAw?start=30&amp;end=50&amp;autoplay=0",
    );
    expect(html).not.toContain("step-video-link");
    expect(html).not.toContain("step-video-player");
    expect(html).toContain("Player unavailable? Open YouTube (no end limit)");
    const parsed = extractRecipe(html);
    expect(parsed.steps[0]?.timing).toEqual(timing);
    expect(await renderRecipe(parsed, template)).toBe(html);
    expect(html).toContain(".step-clip { display: none !important;");
    expect(html).toContain("display: none !important;");
  });
  test("uses absolute video seconds and formats hour-long source ranges independently of cooking minutes", async () => {
    const range = {
      startSeconds: 3671,
      endSeconds: 3700,
      evidence: { he: "Verified captions" },
    };
    const urls = youtubeClipUrls("KCA7EBy1RAw", range);
    expect(new URL(urls.embed).searchParams.get("end")).toBe("3700");
    expect(urls.source.endsWith("&t=3671s")).toBe(true);
    expect(videoTimestamp(range.startSeconds)).toBe("1:01:11");
    expect(videoTimestamp(range.endSeconds)).toBe("1:01:40");
    const data = videoFixture();
    if (!data.video?.youtube) throw new Error("Missing fixture video");
    data.steps.push({
      id: "second",
      text: { he: "A concurrent action" },
      timing: { min: 5, max: 10, estimated: false },
      videoRange: { ...range, startSeconds: 10, endSeconds: 25 },
    });
    expect(parseRecipe(data).steps).toHaveLength(2);
  });
  test.each([
    [-1, 25],
    [0.5, 25],
    [0, 25.5],
    [25, 25],
    [26, 25],
    [0, 101],
    [0, Infinity],
    [NaN, 25],
    [0, Number.MAX_SAFE_INTEGER + 1],
  ])(
    "rejects invalid or out-of-bounds range %s–%s",
    (startSeconds, endSeconds) => {
      const data = videoFixture();
      const step = data.steps[0];
      if (!step?.videoRange) throw new Error("Missing fixture range");
      step.videoRange = { ...step.videoRange, startSeconds, endSeconds };
      expect(() => parseRecipe(data)).toThrow("videoRange");
    },
  );
  test("requires complete step evidence, matching source metadata and localized controls", async () => {
    const data = videoFixture();
    const step = data.steps[0];
    if (!step || !data.video?.youtube) throw new Error("Missing fixture video");
    const clip = step.videoRange;
    delete step.videoRange;
    expect(() => parseRecipe(data)).toThrow("required for every");
    step.videoRange = clip;
    data.video.sourceUrl =
      "https://www.youtube.com.evil.example/watch?v=KCA7EBy1RAw";
    expect(() => parseRecipe(data)).toThrow("must match");
    data.video.sourceUrl = "https://www.youtube.com/watch?v=KCA7EBy1RAw";
    data.video.youtube.id = 'bad"video';
    expect(() => parseRecipe(data)).toThrow("video ID");
    data.video.youtube.id = "KCA7EBy1RAw";
    if (!step.videoRange) throw new Error("Missing fixture range");
    step.videoRange.evidence = {};
    expect(() => parseRecipe(data)).toThrow("evidence.he");
    step.videoRange.evidence = { he: "Verified captions" };
    const ui = data.locales.he?.ui;
    if (!ui) throw new Error("Missing fixture locale");
    delete ui.stepVideoFallback;
    expect(() => parseRecipe(data)).toThrow("ui.stepVideoFallback");
    ui.stepVideoFallback = "Open source";
    delete data.video.youtube;
    expect(() => parseRecipe(data)).toThrow("requires video.youtube");
  });
});

describe("static JSON authoring", () => {
  test("shares localized catalog navigation and theme controls on recipe pages", async () => {
    const data = fixture();
    const ui = data.locales.he?.ui;
    if (!ui) throw new Error("Missing fixture UI");
    ui.backToCatalog = "Recipes <catalog>";
    ui.darkMode = "Dark mode";
    const html = await renderRecipe(data, template);
    expect(html).toContain('class="site-header"');
    expect(html).toContain('class="catalog-link" href="index.html"');
    expect(html).toContain("Recipes &lt;catalog&gt;");
    expect(html).toContain('aria-label="Dark mode" title="Dark mode"');
    expect(html).toContain('id="theme-toggle"');
    delete ui.darkMode;
    expect(() => parseRecipe(data)).toThrow("ui.darkMode");
  });
  test("escapes untrusted content, script terminators and replacement metacharacters", async () => {
    const data = fixture();
    data.title.he = '</script><img src=x onerror="alert(1)"> $&';
    const ui = data.locales.he?.ui;
    if (!ui) throw new Error("Missing fixture UI");
    ui.copied = 'Copied " safely & <done>';
    ui.copyFailed = 'Failed " safely & <fallback>';
    const html = await renderRecipe(data, template);
    expect(html).toContain("&lt;/script&gt;&lt;img");
    expect(html).not.toContain("<img src=x");
    expect(recipeDataScript(html).json).toContain("\\u003c/script\\u003e");
    expect(extractRecipe(html).title.he).toBe(data.title.he);
    expect(html).toContain('data-copied="Copied &quot; safely &amp; <done>"');
    expect(html).toContain(
      'data-copy-failed="Failed &quot; safely &amp; <fallback>"',
    );
    expect(html.match(/<script\b/g)?.length).toBe(6);
  });
  test("generates static text, accessible controls and RTL-safe numeric sequences", async () => {
    expect(template).toBe(referenceTemplate);
    const html = await renderRecipe(fixture(), template);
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
  });
  test("selects a complete second locale, with no silent language fallback", async () => {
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
    const html = await renderRecipe(data, template, "en");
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
  test("rejects malformed, ambiguous or incomplete authoring input", async () => {
    expect(() =>
      extractRecipe(
        '<script id="recipe-data" type="application/json">oops</script>',
      ),
    ).toThrow("invalid JSON");
    const html = await renderRecipe(fixture(), template);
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
  test("renders optional media and source attribution only when provided", async () => {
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
    const html = await renderRecipe(data, template);
    expect(html).toContain('id="gallery-title"');
    expect(html).toContain('id="video-title"');
    expect(html).toContain('href="https://example.com/video"');
    expect(html).toContain("Fixture author");
    expect(html).toContain(">Archive</a>");
    expect(html).not.toContain("<video ");
    data.video.src = "data:video/webm;base64,dmlkZW8=";
    data.video.poster = image.src;
    data.video.captions = {
      src: "data:text/vtt;base64,V0VCVlRU",
      language: "he",
      label: { he: "כתוביות" },
    };
    const embedded = await renderRecipe(data, template);
    expect(embedded).toContain(
      '<source src="data:video/webm;base64,dmlkZW8=" type="video/webm">',
    );
    expect(embedded).toContain(
      'kind="captions" src="data:text/vtt;base64,V0VCVlRU" srclang="he" label="כתוביות" default',
    );
    expect(embedded).not.toContain('style="max-block-size');
    data.hero.src = "https://example.com/photo.jpg";
    expect(() => renderRecipe(data, template)).toThrow("embedded base64 image");
  });
  test("provides an initially off native price switch only for recipes with offers", async () => {
    const data = mushroom();
    const ui = data.locales.he?.ui;
    if (!ui) throw new Error("Missing fixture UI");
    ui.showPrices = "Show prices";
    const html = await renderRecipe(data, template);
    expect(html).toContain(
      '<input type="checkbox" role="switch" id="show-prices">',
    );
    expect(html).toMatch(
      /aria-hidden="true"><\/span>\s*Show prices\s*<\/label>/,
    );
    expect(html).toContain('class="recipe-cost shopping-only"');
    expect(html).toContain('class="ingredient-offers shopping-only"');
    expect(html).toContain('id="method-title"');
  });
  test("preserves grouped methods, exact compound timings, notes and source references", async () => {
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
    const html = await renderRecipe(data, template);
    expect(extractRecipe(html)).toEqual(parseRecipe(data));
    expect(html).toContain('<h3 class="step-section">First variation</h3>');
    expect(html).toContain("optional soak of at least 30 minutes");
    expect(html).toContain('aria-labelledby="note-storage"');
    expect(html).toContain("<li>Freeze in a sealed container.</li>");
    expect(html).toMatch(
      />\s*Original linked attribution\s*<\/a>\s*\.\s+Adapted from a cookbook\./,
    );
    expect(html).toMatch(
      /href="https:\/\/example.com\/book">\s*Cookbook\s*<\/a>/,
    );
    expect(
      html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ""),
    ).not.toContain("undefined");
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
  test("prerenders product links and provenance inside native localized disclosures", async () => {
    const data = mushroom();
    const ui = data.locales.he?.ui;
    if (!ui) throw new Error("Missing fixture UI");
    ui.offerMoreDetails = "More product details";
    ui.viewProductShort = "View product";
    const html = await renderRecipe(data, template);
    expect(html).toMatch(
      /<details class="offer-extra">\s*<summary>More product details<\/summary>/,
    );
    const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
    for (const offer of Object.values(data.shopping?.offers ?? {})) {
      expect(markup).toContain(`href="${offer.url.replaceAll("&", "&amp;")}"`);
    }
    expect(html).not.toContain('id="store-popover"');
    expect(html).not.toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("getBoundingClientRect");
    expect(html).toMatch(
      /aria-label="לצפייה במוצר בחנות — אינטרנט, לשונית חדשה">\s*View product/,
    );
  });
  test("renders unknown and zero prices and per-offer provenance without client code", async () => {
    const data = mushroom();
    const shopping = data.shopping;
    const ingredient = data.ingredientGroups
      .flatMap((group) => group.items)
      .find((item) => item.offerIds.length);
    const id = ingredient?.offerIds[0];
    const offer = id && shopping?.offers[id];
    const ui = data.locales.he?.ui;
    if (!shopping || !offer || !ui) throw new Error("Missing shopping fixture");
    delete shopping.cost;
    offer.priceAgorot = null;
    offer.sourceUpdatedAt = null;
    offer.storeId = null;
    ui.unknownPrice = "Unknown price";
    ui.sourceDateUnknown = "Unknown source date";
    ui.branchUnknown = "Unknown branch";
    const block = async () =>
      (await renderRecipe(data, template))
        .split(`data-offer="${id}"`)[1]
        ?.split("</details>")[0];
    const unknown = await block();
    expect(unknown).toContain("Unknown price");
    expect(unknown).toContain("Unknown source date");
    expect(unknown).toContain("Unknown branch");
    offer.priceAgorot = 0;
    offer.sourceUpdatedAt = "2026-12-10";
    offer.storeId = "fixture-branch";
    const known = await block();
    expect(known).not.toContain("Unknown price");
    expect(known).toContain(
      new Intl.NumberFormat("he", {
        style: "currency",
        currency: "ILS",
      }).format(0),
    );
    expect(known).toContain("2026-12-10");
    expect(known).toContain("fixture-branch");
  });
  test("regenerates deterministically and preserves verified mushroom content", async () => {
    const data = mushroom();
    const html = await renderRecipe(data, template);
    expect(await renderRecipe(extractRecipe(html), template)).toBe(html);
    expect(await renderRecipe(data, template.replace(/\r?\n/g, "\r\n"))).toBe(
      html,
    );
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
  test("rounds each line and keeps mutually exclusive cheeses separate", async () => {
    const costs = calculateCosts(mushroom());
    expect(costs.map((variant) => variant.total)).toEqual([3543, 4846]);
    expect(costs[0]?.lines.map((line) => line.amount)).toEqual([
      587, 2211, 745,
    ]);
    const data = mushroom();
    const variant = data.shopping?.cost?.variants[0];
    if (!variant) throw new Error("Missing fixture variant");
    variant.id = "title";
    const html = await renderRecipe(data, template);
    expect(html.match(/id="cost-title"/g)).toHaveLength(1);
    expect(html).toContain('id="cost-total-title"');
  });
  test("rejects missing prices, incompatible units and conditional prices; preserves zero", async () => {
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
  test("rejects invented links, broken references, duplicate alternatives and unequal coverage", async () => {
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
