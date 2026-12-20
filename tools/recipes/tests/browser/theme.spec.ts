import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadPages, repositoryRoot } from "../../src/site-data.ts";

const pages = await loadPages();
const files = new Map(
  pages.map((page) => [
    `/recipes/${page.slug}.html`,
    join(repositoryRoot, `${page.slug}.html`),
  ]),
);
const server = createServer((request, response) => {
  const file = files.get(
    new URL(request.url ?? "/", "http://localhost").pathname,
  );
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  readFile(file)
    .then((html) => {
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(html);
    })
    .catch((error) => {
      console.error("Could not serve the theme-test page.", error);
      response.writeHead(500).end();
    });
});
let origin: string;
const url = (slug: string) => `${origin}/recipes/${slug}.html`;

test.beforeAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing test server address");
  origin = `http://127.0.0.1:${address.port}`;
});
test.afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});
test.beforeEach(async ({ context }) => {
  await context.route(/^https?:/, (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
});

for (const theme of ["dark", "light"] as const) {
  test(`saved ${theme} choice survives catalog/recipe navigation, reload and browser history`, async ({
    page,
  }) => {
    await page.emulateMedia({
      colorScheme: theme === "dark" ? "light" : "dark",
    });
    await page.goto(url("index"));
    await page.locator("#theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe(
      theme,
    );
    await page
      .locator('.recipe-card[href="homemade-veal-shawarma.html"]')
      .click();
    await expect(page).toHaveURL(url("homemade-veal-shawarma"));
    await expect(page.locator("#theme-toggle")).toHaveAttribute(
      "aria-pressed",
      String(theme === "dark"),
    );
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.locator(".catalog-link").click();
    await expect(page).toHaveURL(url("index"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.goBack();
    await expect(page).toHaveURL(url("homemade-veal-shawarma"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.locator("#theme-toggle").click();
    const changed = theme === "dark" ? "light" : "dark";
    await page.goForward();
    await expect(page).toHaveURL(url("index"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", changed);
    await page.goBack();
    await expect(page).toHaveURL(url("homemade-veal-shawarma"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", changed);
    await page.locator(".catalog-link").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", changed);
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("html")).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe(
      changed,
    );
  });
}

test("every page restores the saved theme before its body is parsed", async ({
  context,
  page,
}) => {
  await context.addInitScript(() => {
    localStorage.setItem("recipes:theme", "dark");
    const observer = new MutationObserver(() => {
      if (document.body) {
        Reflect.set(
          window,
          "themeAtBody",
          document.documentElement.dataset.theme,
        );
        observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  for (const source of pages) {
    await page.goto(url(source.slug));
    expect(await page.evaluate(() => Reflect.get(window, "themeAtBody"))).toBe(
      "dark",
    );
    await expect(page.locator("#theme-toggle")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("html")).toHaveCSS(
      "background-color",
      "rgb(28, 27, 24)",
    );
  }
});

test("system changes are followed without saving an implicit preference", async ({
  page,
}) => {
  await page.goto(url("mushroom-cannelloni"));
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("#theme-toggle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("#theme-toggle")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBeNull();
});

test("blocked storage reports the limitation without breaking the toggle or other controls", async ({
  context,
  page,
}) => {
  const warnings: string[] = [];
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "warning") warnings.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await context.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage blocked", "SecurityError");
      },
    });
  });
  await page.goto(url("mushroom-cannelloni"));
  await page.locator("#theme-toggle").click();
  await expect(page.locator("#theme-toggle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#copy-ingredients")).toBeVisible();
  expect(warnings.some((message) => message.includes("Could not read"))).toBe(
    true,
  );
  expect(warnings.some((message) => message.includes("Could not save"))).toBe(
    true,
  );
  expect(errors).toEqual([]);
});

test("invalid saved values use the system preference and cached history restores the latest saved choice", async ({
  context,
  page,
}) => {
  await context.addInitScript(() => localStorage.setItem("theme", "invalid"));
  await page.goto(url("index"));
  await expect(page.locator("#theme-toggle")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.evaluate(() => {
    localStorage.setItem("theme", "dark");
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });

  await expect(page.locator("#theme-toggle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("Astro UI preferences take precedence over legacy choices", async ({
  context,
  page,
}) => {
  await context.addInitScript(() => {
    localStorage.setItem("recipes:theme", "dark");
    localStorage.setItem("theme", "light");
  });
  await page.goto(url("index"));
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("#theme-toggle")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("a saved system preference follows device changes and toggles from the resolved theme", async ({
  context,
  page,
}) => {
  await context.addInitScript(() => localStorage.setItem("theme", "system"));
  await page.goto(url("index"));
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("#theme-toggle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".sun-icon")).toBeVisible();
  await page.locator("#theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe(
    "light",
  );
});
