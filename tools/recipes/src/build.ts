import { parseArgs } from "node:util";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { loadPages, repositoryRoot } from "./site-data.ts";
import { extractRecipe } from "./data.ts";
import { extractIndex } from "./index.ts";

export async function buildPages(input?: string, locale?: string) {
  const pages = await loadPages(input, locale);
  const directory = await mkdtemp(join(tmpdir(), "recipes-astro-"));
  try {
    const child = Bun.spawn(
      [
        "node",
        fileURLToPath(new URL("../scripts/astro-build.mjs", import.meta.url)),
      ],
      {
        cwd: fileURLToPath(new URL("../", import.meta.url)),
        env: {
          ...process.env,
          ASTRO_TELEMETRY_DISABLED: "1",
          RECIPES_OUTPUT: directory,
          RECIPES_INPUT: input ?? "",
          RECIPES_LOCALE: locale ?? "",
        },
        stdout: "pipe",
        stderr: "pipe",
        timeout: 120_000,
      },
    );
    const [exitCode, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    if (exitCode !== 0)
      throw new Error(`Astro build failed:\n${stderr || stdout}`);
    return await Promise.all(
      pages.map(async (page) => {
        const html = (
          await Bun.file(join(directory, `${page.slug}.html`)).text()
        ).replace(/[ \t]+$/gm, "");
        if (
          /<script\b[^>]*\ssrc\s*=|<link\b[^>]*\brel=["']stylesheet["']|<astro-island\b/i.test(
            html,
          )
        )
          throw new Error(`${page.slug}: output must remain standalone HTML`);
        const data =
          page.kind === "index" ? extractIndex(html) : extractRecipe(html);
        if (JSON.stringify(data) !== JSON.stringify(page.data))
          throw new Error(`${page.slug}: generated recipe data changed`);
        return { page, html };
      }),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function writeHtml(path: string, html: string) {
  const temporary = `${path}.${crypto.randomUUID()}.tmp`;
  try {
    await Bun.write(temporary, html);
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function buildSite(check = false) {
  const rendered = await buildPages();
  for (const { page, html } of rendered) {
    const path = join(repositoryRoot, `${page.slug}.html`);
    if (check) {
      const existing = await Bun.file(path).text();
      if (existing.replace(/\r\n/g, "\n") !== html.replace(/\r\n/g, "\n"))
        throw new Error(`${path} differs from its JSON; regenerate it`);
    }
  }
  if (!check)
    for (const { page, html } of rendered)
      await writeHtml(join(repositoryRoot, `${page.slug}.html`), html);
  console.log(
    `${check ? "Checked" : "Rendered"} ${rendered.length} standalone Astro pages.`,
  );
}

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({
      args: process.argv.slice(2),
      options: { check: { type: "boolean" }, help: { type: "boolean" } },
      allowPositionals: true,
    });
    if (positionals.length) throw new Error("Unexpected arguments; use --help");
    if (values.help)
      console.log(
        "Usage: npm run build [-- --check]\nBuilds every root page with Astro. --check compares without writing.",
      );
    else await buildSite(values.check);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Site build failed");
    process.exitCode = 1;
  }
}
