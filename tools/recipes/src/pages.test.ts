import { expect, test } from "bun:test";
import { join } from "node:path";
import { buildPages } from "./build.ts";
import { repositoryRoot } from "./site-data.ts";
import { extractRecipe } from "./data.ts";
import { extractIndex } from "./index.ts";

const rendered = await buildPages();
for (const { page, html } of rendered) {
  test(`${page.slug}.html matches its Astro components without changing embedded content`, async () => {
    const source = await Bun.file(
      join(repositoryRoot, `${page.slug}.html`),
    ).text();
    expect(html).toBe(source.replace(/\r\n/g, "\n"));
    expect(html).not.toContain("{{");
    expect(html).not.toMatch(
      /<script\b[^>]*\ssrc=|<link\b[^>]*rel="stylesheet"|<astro-island/,
    );
    if (page.kind === "index") {
      expect(extractIndex(html)).toEqual(extractIndex(source));
      expect(html.match(/class="recipe-card(?: has-image)?"/g)).toHaveLength(
        page.data.recipes.length,
      );
    } else {
      expect(extractRecipe(html)).toEqual(extractRecipe(source));
      expect(html.match(/class="step-time"/g)).toHaveLength(
        page.data.steps.length,
      );
      expect(html.match(/data-ingredient="/g)).toHaveLength(
        page.data.ingredientGroups.flatMap((group) => group.items).length,
      );
    }
  });
}
