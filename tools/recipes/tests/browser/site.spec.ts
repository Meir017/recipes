import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPages, repositoryRoot } from "../../src/site-data.ts";
import { filterIndex } from "../../src/index-interactions.ts";

const pages = await loadPages();
const url = (slug: string) =>
  pathToFileURL(join(repositoryRoot, `${slug}.html`)).href;
const mushroom = pages.find((page) => page.slug === "mushroom-cannelloni");
if (!mushroom || mushroom.kind !== "recipe")
  throw new Error("Missing shopping fixture");
const ingredientText = mushroom.data.ingredientGroups
  .flatMap((group) => [
    ...(group.title ? [`\n${group.title[mushroom.locale]}`] : []),
    ...group.items.map((item) => `- ${item.text[mushroom.locale]}`),
  ])
  .join("\n")
  .trim();

test.beforeEach(async ({ context }) => {
  await context.setOffline(true);
  await context.route(/^https?:/, (route) => route.abort());
});

for (const source of pages) {
  test(`${source.slug}: standalone content, media, links, layout and print`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url(source.slug));
    await expect(page.locator("html")).toHaveAttribute("lang", source.locale);
    await expect(page.locator("h1")).toHaveCount(1);
    const theme = page.locator("#theme-toggle");
    await expect(theme).toBeVisible();
    await expect(theme).toHaveAttribute("aria-pressed", "false");
    const name = await theme.getAttribute("aria-label");
    if (source.kind === "recipe") {
      await expect(page.locator(".catalog-link")).toBeVisible();
      await expect(page.locator(".catalog-link")).toHaveAttribute(
        "href",
        "index.html",
      );
      await expect(page.locator(".catalog-link")).toHaveText(
        source.data.locales[source.locale]?.ui.backToCatalog ?? "",
      );
    }
    const { runtime, ...structure } = await page.evaluate(async () => {
      for (const image of document.images) image.loading = "eager";
      await Promise.all([...document.images].map((image) => image.decode()));
      const ids = [...document.querySelectorAll("[id]")].map((node) => node.id);
      const rules = [...document.styleSheets].flatMap((sheet) => [
        ...sheet.cssRules,
      ]);
      return {
        sharedStyleRules: [
          ...["*", "[hidden]", "a"].map(
            (selector) =>
              rules.filter(
                (rule) =>
                  rule instanceof CSSStyleRule &&
                  rule.selectorText === selector,
              ).length,
          ),
          rules
            .filter(
              (rule): rule is CSSMediaRule =>
                rule instanceof CSSMediaRule &&
                rule.media.mediaText === "print",
            )
            .flatMap((rule) => [...rule.cssRules])
            .filter(
              (rule) =>
                rule instanceof CSSStyleRule && rule.selectorText === ":root",
            ).length,
        ],
        overflow: document.documentElement.scrollWidth > innerWidth,
        uniqueIds: new Set(ids).size === ids.length,
        brokenJumps: [
          ...document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'),
        ].filter((link) => !document.getElementById(link.hash.slice(1))).length,
        externalAssets: document.querySelectorAll(
          'script[src], link[rel="stylesheet"], img:not([src^="data:image/"]), video source:not([src^="data:video/"])',
        ).length,
        runtime: {
          scripts: [...document.scripts].map((script) => ({
            type: script.type,
            id: script.id,
            bytes: new TextEncoder().encode(script.textContent ?? "")
              .byteLength,
            readsAuthoringData: /(?:recipe|index)-data|JSON\.parse/.test(
              script.textContent ?? "",
            ),
          })),
          handlers: [...document.querySelectorAll("*")].flatMap((element) =>
            [...element.attributes]
              .filter((attribute) => /^on/i.test(attribute.name))
              .map((attribute) => ({
                name: attribute.name,
                value: attribute.value,
              })),
          ),
          javascriptLinks: [...document.querySelectorAll("a[href]")]
            .map((link) => link.getAttribute("href") ?? "")
            .filter((href) => /^\s*javascript:/i.test(href)),
        },
      };
    });
    expect(structure).toEqual({
      sharedStyleRules: [1, 1, 1, 1],
      overflow: false,
      uniqueIds: true,
      brokenJumps: 0,
      externalAssets: 0,
    });
    const dataScripts = runtime.scripts.filter(
      (script) => script.type === "application/json",
    );
    expect(dataScripts).toHaveLength(1);
    expect(dataScripts[0]?.id).toBe(
      source.kind === "index" ? "index-data" : "recipe-data",
    );
    const executable = runtime.scripts.filter(
      (script) => script.type !== "application/json",
    );
    expect(executable.length).toBeLessThanOrEqual(
      source.kind === "index" ? 4 : 5,
    );
    expect(
      executable.every((script) =>
        ["", "text/javascript", "module"].includes(script.type),
      ),
    ).toBe(true);
    expect(
      executable.reduce((bytes, script) => bytes + script.bytes, 0),
    ).toBeLessThanOrEqual(source.kind === "index" ? 5947 : 4785);
    expect(runtime.handlers).toEqual([]);
    expect(executable.every((script) => !script.readsAuthoringData)).toBe(true);
    expect(runtime.javascriptLinks).toEqual([]);
    const json = await page
      .locator(
        `script#${source.kind === "index" ? "index-data" : "recipe-data"}`,
      )
      .textContent();
    expect(JSON.parse(json ?? "")).toEqual(source.data);
    if (source.kind === "recipe") {
      expect(await page.locator(".ingredient-text").allTextContents()).toEqual(
        source.data.ingredientGroups.flatMap((group) =>
          group.items.map((item) => item.text[source.locale]),
        ),
      );
      expect(await page.locator(".step-description").allTextContents()).toEqual(
        source.data.steps.map((step) => step.text[source.locale]),
      );
      const offers = source.data.ingredientGroups.flatMap((group) =>
        group.items.flatMap((ingredient) =>
          ingredient.offerIds.map((id) => {
            const offer = source.data.shopping?.offers[id];
            if (!offer) throw new Error(`Missing offer: ${id}`);
            return offer;
          }),
        ),
      );
      expect(await page.locator(".offer-title").allTextContents()).toEqual(
        offers.map((offer) => offer.name[source.locale]),
      );
      expect(await page.locator(".offer-detail").allTextContents()).toEqual(
        offers.map((offer) => offer.detail[source.locale]),
      );
      expect(
        await page
          .locator(".offer-actions a")
          .evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute("href")),
          ),
      ).toEqual(offers.map((offer) => offer.url));
      await expect(page.locator(".step-time")).toHaveCount(
        source.data.steps.length,
      );
      if (source.data.video?.youtube) {
        const frames = await page
          .locator(".step-clip iframe")
          .evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute("src")),
          );
        expect(frames).toHaveLength(source.data.steps.length);
        source.data.steps.forEach((step, index) => {
          const frame = new URL(frames[index] ?? "");
          expect(frame.hostname).toBe("www.youtube-nocookie.com");
          expect(frame.searchParams.get("start")).toBe(
            String(step.videoRange?.startSeconds),
          );
          expect(frame.searchParams.get("end")).toBe(
            String(step.videoRange?.endSeconds),
          );
        });
      }
    } else {
      await expect(page.locator(".recipe-card")).toHaveCount(
        source.data.recipes.length,
      );
      await expect(page.locator(".recipe-image")).toHaveCount(
        source.data.recipes.filter((recipe) => recipe.image).length,
      );
    }
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(theme).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveCSS(
      "background-color",
      "rgb(28, 27, 24)",
    );
    await expect(page.locator(".sun-icon")).toBeVisible();
    await expect(page.locator(".moon-icon")).toBeHidden();
    if (source.kind === "recipe") {
      const ratios = await page.evaluate(() => {
        function luminance(color: string) {
          const channels = color
            .match(/[\d.]+/g)
            ?.slice(0, 3)
            .map(Number);
          if (!channels || channels.length !== 3)
            throw new Error(`Unexpected color: ${color}`);
          return channels
            .map((value) => {
              const channel = value / 255;
              return channel <= 0.04045
                ? channel / 12.92
                : ((channel + 0.055) / 1.055) ** 2.4;
            })
            .reduce(
              (sum, value, index) =>
                sum + value * ([0.2126, 0.7152, 0.0722][index] ?? 0),
              0,
            );
        }
        return [
          [".description", "main"],
          [".ingredient-text", ".ingredients"],
          [".step-time", "main"],
          [".catalog-link", "html"],
        ].map(([text, surface]) => {
          const element = document.querySelector(text ?? "");
          const background = document.querySelector(surface ?? "");
          if (!element || !background)
            throw new Error("Missing contrast sample");
          const a = luminance(getComputedStyle(element).color);
          const b = luminance(getComputedStyle(background).backgroundColor);
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        });
      });
      for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
    await theme.focus();
    await page.keyboard.press("Enter");
    await expect(theme).toHaveAttribute("aria-pressed", "false");
    await page.emulateMedia({ colorScheme: "light" });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(theme).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Space");
    await expect(theme).toHaveAttribute("aria-pressed", "true");
    await expect(theme).toHaveAttribute("aria-label", name ?? "");
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".site-header")).toBeHidden();
    await expect(theme).toBeHidden();
    await expect(page.locator("html")).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    if (source.kind === "recipe")
      await expect(page.locator("main")).toHaveCSS(
        "background-color",
        "rgb(255, 255, 255)",
      );
    await expect(
      page.locator(
        source.kind === "index" ? "#theme-toggle" : ".ingredient-copy",
      ),
    ).toBeHidden();
    expect(
      await page
        .locator(".step-clip")
        .evaluateAll((nodes) =>
          nodes.every((node) => getComputedStyle(node).display === "none"),
        ),
    ).toBe(true);
    expect(errors).toEqual([]);
    if (source.kind === "recipe") {
      await page.emulateMedia({ media: "screen" });
      await page.locator(".catalog-link").focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(url("index"));
      await expect(page.locator(".recipe-card")).toHaveCount(pages.length - 1);
    }
  });
}

test("shared header fits narrow phones and supports an offline catalog round trip", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(url("homemade-veal-shawarma"));
  const header = page.locator(".site-header");
  await expect(header).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const toggle = await page.locator("#theme-toggle").boundingBox();
  expect(toggle?.width).toBeGreaterThanOrEqual(44);
  expect(toggle?.height).toBeGreaterThanOrEqual(44);
  await page.locator(".catalog-link").click();
  await expect(page).toHaveURL(url("index"));
  await page
    .locator('.recipe-card[href="homemade-veal-shawarma.html"]')
    .click();
  await expect(page).toHaveURL(url("homemade-veal-shawarma"));
  await expect(page.locator("#theme-toggle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("index search, theme keyboard toggle, system changes and light printing", async ({
  page,
}) => {
  await page.goto(url("index"));
  const search = page.locator("#recipe-search");
  await search.fill("פטריות");
  await expect(page.locator("#recipe-list > li:visible")).toHaveCount(3);
  await expect(
    page.locator("#recipe-navigation > li:not([hidden])"),
  ).toHaveCount(3);
  await search.fill("no-such-recipe");
  await expect(page.locator("#no-results")).toBeVisible();
  await page.locator("#clear-search").click();
  await expect(page.locator(".recipe-card:visible")).toHaveCount(
    pages.length - 1,
  );
  await page.emulateMedia({ colorScheme: "dark" });
  const toggle = page.locator("#theme-toggle");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "light" });
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ media: "print" });
  expect(
    await page
      .locator("html")
      .evaluate((node) => getComputedStyle(node).backgroundColor),
  ).toBe("rgb(255, 255, 255)");
  await expect(toggle).toBeHidden();
});

test("catalog search uses localized metadata without parsing the authoring JSON", async ({
  context,
  page,
}) => {
  const catalog = pages.find((source) => source.kind === "index");
  if (!catalog || catalog.kind !== "index")
    throw new Error("Missing catalog fixture");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await context.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const data = document.getElementById("index-data");
      if (data) {
        data.remove();
        observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto(url("index"));
  await expect(page.locator("#index-data")).toHaveCount(0);
  await expect(
    page.locator("#recipe-list > [data-search-keywords]"),
  ).toHaveCount(catalog.data.recipes.length);
  await expect(
    page.locator("#recipe-navigation [data-search-keywords]"),
  ).toHaveCount(0);
  for (const query of [
    "ריקוטה",
    " פִּטְרִיּוֹת ",
    "פטריות ריקוטה",
    "GLUTEN FREE",
    "no-such-recipe",
    "  ",
  ]) {
    await page.locator("#recipe-search").fill(query);
    const expected = filterIndex(catalog.data.recipes, catalog.locale, query);
    for (const list of ["recipe-list", "recipe-navigation"])
      expect(
        await page
          .locator(`#${list} > li:not([hidden])`)
          .evaluateAll((rows) =>
            rows.map((row) => row.getAttribute("data-recipe")),
          ),
      ).toEqual(expected);
    await expect(page.locator("#results-count")).toHaveText(
      (catalog.data.locales[catalog.locale]?.ui.resultsCount ?? "")
        .replaceAll("{count}", String(expected.length))
        .replaceAll("{total}", String(catalog.data.recipes.length)),
    );
  }
  await page.locator("#recipe-search").fill("no-such-recipe");
  await page.locator("#recipe-search").press("Escape");
  await expect(page.locator("#recipe-search")).toHaveValue("");
  await expect(page.locator("#recipe-list > li:not([hidden])")).toHaveCount(
    catalog.data.recipes.length,
  );
  expect(errors).toEqual([]);
});

test("print action invokes the browser print command", async ({ page }) => {
  await page.goto(url(mushroom.slug));
  await page.evaluate(() => {
    window.print = () => Reflect.set(window, "printInvoked", true);
  });
  const label = mushroom.data.locales[mushroom.locale]?.ui.print;
  if (!label) throw new Error("Missing print label");
  await page.getByRole("button", { name: label, exact: true }).click();
  expect(await page.evaluate(() => Reflect.get(window, "printInvoked"))).toBe(
    true,
  );
});

test("copy and print components initialize without the recipe JSON data block", async ({
  context,
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await context.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const data = document.getElementById("recipe-data");
      if (data) {
        data.remove();
        observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto(url(mushroom.slug));
  await expect(page.locator("#recipe-data")).toHaveCount(0);
  await page.evaluate(() => {
    window.print = () => Reflect.set(window, "printInvoked", true);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          Reflect.set(window, "copiedIngredients", text);
        },
      },
    });
  });
  await page.locator("#print-recipe").click();
  await page.locator("#copy-ingredients").click();
  expect(await page.evaluate(() => Reflect.get(window, "printInvoked"))).toBe(
    true,
  );
  expect(
    await page.evaluate(() => Reflect.get(window, "copiedIngredients")),
  ).toBe(ingredientText);
  await expect(page.locator("#copy-status")).toHaveText(
    mushroom.data.locales[mushroom.locale]?.ui.copied ?? "",
  );
  expect(errors).toEqual([]);
});

test("ingredient copying preserves only grouped ingredients and handles blocked or unavailable clipboard access", async ({
  page,
}) => {
  await page.goto(url(mushroom.slug));
  await page.locator(".prices-toggle").click();
  await page.locator(".store-offer > summary").first().click();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          Reflect.set(window, "copiedIngredients", text);
        },
      },
    });
  });
  await page.locator("#copy-ingredients").click();
  expect(
    await page.evaluate(() => Reflect.get(window, "copiedIngredients")),
  ).toBe(ingredientText);
  await expect(page.locator("#copy-status")).toHaveText(
    mushroom.data.locales[mushroom.locale]?.ui.copied ?? "",
  );
  for (const available of [true, false]) {
    await page.evaluate((available) => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: available
          ? {
              writeText: async () => {
                throw new DOMException("Clipboard blocked", "NotAllowedError");
              },
            }
          : undefined,
      });
    }, available);
    await page.locator("#copy-ingredients").click();
    const textarea = page.locator("#ingredients-text");
    await expect(textarea).toBeVisible();
    await expect(textarea).toHaveValue(ingredientText);
    await expect(textarea).toBeFocused();
    await expect(page.locator("#copy-status")).toHaveText(
      mushroom.data.locales[mushroom.locale]?.ui.copyFailed ?? "",
    );
    expect(
      await textarea.evaluate((node) => {
        if (!(node instanceof HTMLTextAreaElement))
          throw new Error("Expected copy textarea");
        return node.selectionEnd - node.selectionStart;
      }),
    ).toBe(ingredientText.length);
  }
});

test("native shopping disclosures support keyboard, touch, theme and print", async ({
  page,
}, testInfo) => {
  await page.goto(url(mushroom.slug));
  const offer = page.locator(".store-offer").first();
  const badge = offer.locator(":scope > summary");
  const content = offer.locator(".offer-content");
  await expect(badge).toBeHidden();
  await page.locator(".prices-toggle").click();
  await expect(page.locator("#show-prices")).toBeChecked();
  await badge.focus();
  await page.keyboard.press("Enter");
  await expect(content).toBeVisible();
  const details = offer.locator(".offer-extra > summary");
  if (testInfo.project.use.hasTouch) await details.tap();
  else await details.click();
  await expect(offer.locator(".offer-detail")).toBeVisible();
  if (testInfo.project.use.hasTouch) await badge.tap();
  else await badge.click();
  await expect(content).toBeHidden();
  await badge.focus();
  await page.keyboard.press("Space");
  await expect(content).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator(".prices-toggle").click();
  await expect(content).toBeHidden();
  await page.locator(".prices-toggle").click();
  await expect(content).toBeVisible();
  await page.locator("#theme-toggle").click();
  await expect(content).toHaveCSS("background-color", "rgb(40, 39, 34)");
  await page.emulateMedia({ media: "print" });
  await expect(offer).toBeHidden();
  await expect(page.locator(".ingredient-text").first()).toBeVisible();
  await expect(page.locator("#store-popover")).toHaveCount(0);
});

test("native step clips decode and play offline with the verified durations", async ({
  page,
}) => {
  for (const source of pages.filter(
    (page) => page.kind === "recipe" && page.data.video?.native,
  )) {
    if (source.kind !== "recipe") throw new Error("Expected recipe");
    await page.goto(url(source.slug));
    const clips = page.locator(".step-clip video");
    await expect(clips).toHaveCount(source.data.steps.length);
    for (let index = 0; index < source.data.steps.length; index++) {
      await expect(clips.nth(index)).toHaveCSS("object-fit", "contain");
      const duration = await clips.nth(index).evaluate(async (node) => {
        if (!(node instanceof HTMLVideoElement))
          throw new Error("Expected native video");
        await new Promise<void>((resolve, reject) => {
          node.addEventListener("loadedmetadata", () => resolve(), {
            once: true,
          });
          node.addEventListener(
            "error",
            () => reject(new Error("Clip failed to decode")),
            { once: true },
          );
          node.load();
        });
        return node.duration;
      });
      expect(duration).toBeCloseTo(
        source.data.steps[index]?.videoClip?.durationSeconds ?? 0,
        1,
      );
    }
    await clips.first().evaluate(async (node) => {
      if (!(node instanceof HTMLVideoElement))
        throw new Error("Expected native video");
      await node.play();
      node.pause();
    });
  }
});

test("all pages remain usable without JavaScript, including native price switching", async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    offline: true,
    viewport: testInfo.project.use.viewport,
    colorScheme: "dark",
  });
  try {
    await context.route(/^https?:/, (route) => route.abort());
    const page = await context.newPage();
    for (const source of pages) {
      await page.goto(url(source.slug));
      await expect(page.locator("h1")).toBeVisible();
      await expect(page.locator("html")).toHaveCSS(
        "background-color",
        "rgb(28, 27, 24)",
      );
      expect(
        await page
          .locator("[data-interactive]")
          .evaluateAll((nodes) =>
            nodes.every((node) => getComputedStyle(node).display === "none"),
          ),
      ).toBe(true);
      if (source.kind === "recipe") {
        await expect(page.locator(".catalog-link")).toBeVisible();
        await expect(page.locator(".ingredient-text")).toHaveCount(
          source.data.ingredientGroups.flatMap((group) => group.items).length,
        );
        await expect(page.locator(".step-time")).toHaveCount(
          source.data.steps.length,
        );
        expect(
          await page.locator(".step-description").allTextContents(),
        ).toEqual(source.data.steps.map((step) => step.text[source.locale]));
        if (Object.keys(source.data.shopping?.offers ?? {}).length) {
          await page.locator(".prices-toggle").click();
          await page
            .locator(".store-offer, .offer-extra")
            .evaluateAll((nodes) => {
              for (const node of nodes) {
                if (!(node instanceof HTMLDetailsElement))
                  throw new Error("Expected a native offer disclosure");
                node.open = true;
              }
            });
          await expect(page.locator(".offer-title").first()).toBeVisible();
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            `${source.slug}: expanded shopping details overflow`,
          ).toBe(true);
        }
        const sourceCredit = page.locator("article > footer");
        await expect(
          sourceCredit.locator("a", { hasText: /.+/ }).first(),
        ).toHaveAttribute("href", source.data.source.url);
        await page.emulateMedia({ media: "print" });
        await expect(sourceCredit).toBeVisible();
        await expect(page.locator(".ingredient-text").first()).toBeVisible();
        await expect(page.locator(".step-description").first()).toBeVisible();
        await expect(page.locator(".ingredient-offers").first()).toBeHidden();
        await page.emulateMedia({ media: "screen" });
        await page.locator(".catalog-link").click();
        await expect(page).toHaveURL(url("index"));
      }
    }
    await page.goto(url(mushroom.slug));
    await page.setViewportSize({ width: 320, height: 760 });
    await page.locator(".prices-toggle").click();
    const offer = page.locator(".store-offer").first();
    const summary = offer.locator(":scope > summary");
    await expect(summary).toBeVisible();
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(offer.locator(".offer-title")).toBeVisible();
    await offer.locator(".offer-extra > summary").click();
    await expect(offer.locator(".offer-detail")).toBeVisible();
    await expect(offer.locator(".offer-actions a")).toHaveAttribute(
      "target",
      "_blank",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await summary.click();
    await expect(offer.locator(".offer-content")).toBeHidden();
  } finally {
    await context.close();
  }
});
