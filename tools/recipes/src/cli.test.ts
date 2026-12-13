import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { extractRecipe, recipeDataScript } from "./data.ts";
import { serializeRecipe } from "./render.ts";

test("CLI checks and regenerates safely, preserving the selected locale and failures", async () => {
  const directory = await mkdtemp(join(tmpdir(), "recipe-authoring-test-"));
  const templatePath = fileURLToPath(
    new URL(
      "../../../.github/skills/create-recipe/assets/recipe-template.html",
      import.meta.url,
    ),
  );
  const template = await Bun.file(templatePath).text();
  const data = extractRecipe(
    await Bun.file(
      new URL("../../../mushroom-cannelloni.html", import.meta.url),
    ).text(),
  );
  const translatedTitle = "Synthetic English fixture";
  data.defaultLocale = "he";
  data.locales.en = { dir: "ltr", ui: { ...data.locales.he?.ui } };
  function addSyntheticTranslation(value: unknown): void {
    if (!value || typeof value !== "object") return;
    if (
      !Array.isArray(value) &&
      "he" in value &&
      typeof value.he === "string"
    ) {
      Object.assign(value, { en: `English fixture: ${value.he}` });
    } else
      for (const child of Object.values(value)) addSyntheticTranslation(child);
  }
  addSyntheticTranslation(data);
  data.title.en = translatedTitle;
  const input = join(directory, "recipe.html");
  const output = join(directory, "new.html");
  async function cli(args: string[]) {
    const child = Bun.spawn(
      [
        process.execPath,
        "--no-install",
        "--no-env-file",
        fileURLToPath(new URL("cli.ts", import.meta.url)),
        ...args,
      ],
      { cwd: directory, stdout: "pipe", stderr: "pipe" },
    );
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { code, stdout, stderr };
  }
  try {
    const stale = template
      .replace('lang="{{LANG}}"', 'lang="en"')
      .replace(
        recipeDataScript(template).whole,
        () =>
          `<script type="application/json" id="recipe-data">\n${serializeRecipe(data)}\n</script>`,
      );
    await Bun.write(input, stale);
    expect((await cli([input, "--check"])).code).toBe(1);
    expect(await Bun.file(input).text()).toBe(stale);
    expect((await cli([input])).code).toBe(0);
    const original = await Bun.file(input).text();
    expect(original).toContain(`<h1 id="recipe-title">${translatedTitle}</h1>`);
    expect(original).toContain('<html lang="en" dir="ltr">');
    expect((await cli([input, "--check"])).code).toBe(0);
    expect((await cli([input, "--output", output])).code).toBe(0);
    const refusal = await cli([input, "--output", output]);
    expect(refusal.code).toBe(1);
    expect(refusal.stderr).toContain("already exists");
    expect(await Bun.file(output).text()).toBe(original);
    expect(
      (await cli([input, "--output", templatePath, "--check"])).stderr,
    ).toContain("never overwrite a template");
    expect((await cli([input, "--locale", "fr"])).stderr).toContain(
      "Unsupported locale",
    );
    expect((await cli([input, "--video", "source.mp4"])).stderr).toContain(
      "--video requires --clips",
    );
    expect(
      (await cli([input, "--clips", "ranges.json", "--check"])).stderr,
    ).toContain("--clips cannot");
    const invalidPlan = join(directory, "invalid-ranges.json");
    await Bun.write(invalidPlan, "{}");
    const noVideo = await cli([input, "--clips", invalidPlan]);
    expect(noVideo.code).toBe(1);
    expect(noVideo.stderr).toContain("Native clipping requires");
    expect(await Bun.file(input).text()).toBe(original);
    const invalid = original.replace(
      '"schemaVersion": 1',
      '"schemaVersion": 999',
    );
    await Bun.write(input, invalid);
    expect((await cli([input])).code).toBe(1);
    expect(await Bun.file(input).text()).toBe(invalid);
    expect((await cli(["--help"])).code).toBe(0);
    expect((await cli([])).code).toBe(1);
    expect((await cli(["--not-a-real-flag"])).code).toBe(1);
    const indexInput = join(directory, "index.html");
    const indexHtml = (
      await Bun.file(new URL("../../../index.html", import.meta.url)).text()
    ).replace(/\r\n/g, "\n");
    await Bun.write(
      indexInput,
      indexHtml
        .replace('id="recipe-list"', 'id="stale-list"')
        .replace(/\n/g, "\r\n"),
    );
    expect((await cli([indexInput, "--check"])).code).toBe(1);
    expect((await cli([indexInput])).code).toBe(0);
    expect(await Bun.file(indexInput).text()).toBe(indexHtml);
    expect((await cli([indexInput, "--check"])).code).toBe(0);
    expect((await cli([indexInput, "--clips", invalidPlan])).stderr).toContain(
      "not the index",
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 180_000);
