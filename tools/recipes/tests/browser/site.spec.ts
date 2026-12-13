import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPages, repositoryRoot } from "../../src/site-data.ts";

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
    const structure = await page.evaluate(async () => {
      for (const image of document.images) image.loading = "eager";
      await Promise.all([...document.images].map((image) => image.decode()));
      const ids = [...document.querySelectorAll("[id]")].map((node) => node.id);
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        uniqueIds: new Set(ids).size === ids.length,
        brokenJumps: [
          ...document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'),
        ].filter((link) => !document.getElementById(link.hash.slice(1))).length,
        externalAssets: document.querySelectorAll(
          'script[src], link[rel="stylesheet"], img:not([src^="data:image/"]), video source:not([src^="data:video/"])',
        ).length,
      };
    });
    expect(structure).toEqual({
      overflow: false,
      uniqueIds: true,
      brokenJumps: 0,
      externalAssets: 0,
    });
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
    await page.emulateMedia({ media: "print" });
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
  });
}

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

test("ingredient copying preserves only grouped ingredients and exposes blocked-clipboard fallback", async ({
  page,
}) => {
  await page.goto(url(mushroom.slug));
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
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new DOMException("Clipboard blocked", "NotAllowedError");
        },
      },
    });
  });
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
});

test("shopping disclosure, product popover and Escape still work", async ({
  page,
}, testInfo) => {
  await page.goto(url(mushroom.slug));
  const badge = page.locator(".store-button").first();
  await expect(badge).toBeHidden();
  await page.locator(".prices-toggle").click();
  await expect(page.locator("#show-prices")).toBeChecked();
  if (testInfo.project.use.hasTouch) await badge.tap();
  else await badge.click();
  await expect(page.locator("#store-popover")).toBeVisible();
  const details = page.locator("#toggle-offer-details");
  if (testInfo.project.use.hasTouch) await details.tap();
  else await details.click();
  await expect(page.locator("#offer-extra")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#store-popover")).toBeHidden();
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
      expect(
        await page
          .locator("[data-interactive]")
          .evaluateAll((nodes) =>
            nodes.every((node) => getComputedStyle(node).display === "none"),
          ),
      ).toBe(true);
      if (source.kind === "recipe") {
        await expect(page.locator(".ingredient-text")).toHaveCount(
          source.data.ingredientGroups.flatMap((group) => group.items).length,
        );
        await expect(page.locator(".step-time")).toHaveCount(
          source.data.steps.length,
        );
      }
    }
    await page.goto(url(mushroom.slug));
    await page.locator(".prices-toggle").click();
    await expect(page.locator(".store-button").first()).toBeVisible();
  } finally {
    await context.close();
  }
});
