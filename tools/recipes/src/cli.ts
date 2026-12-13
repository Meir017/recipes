import { parseArgs } from "node:util";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { mkdtemp, rm } from "node:fs/promises";
import { extractRecipe, recipeDataScript } from "./data.ts";
import { serializeRecipe } from "./render.ts";
import { buildPages, writeHtml } from "./build.ts";
import { createNativeClips } from "./native-clips.ts";

export async function runCli(args: string[]) {
  const parsed = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: "boolean" },
      output: { type: "string" },
      locale: { type: "string" },
      check: { type: "boolean" },
      clips: { type: "string" },
      video: { type: "string" },
    },
  });
  if (parsed.values.help) {
    console.log(
      "Usage: bun run render <page.html> [--locale <lang>] [--output <file.html>] [--check]\n       bun run render <recipe.html> --clips <ranges.json> [--video <local.mp4>]\n\nBuilds standalone HTML with Astro from embedded recipe-data or index-data JSON. Requires Node.js >=22.23.4 and Bun. By default regenerates the same file.\n--check validates and compares without writing.\n--clips explicitly generates bounded native step clips using ffmpeg/ffprobe and verified ranges; uses the embedded original video or --video. No downloads or publishing actions.",
    );
    return;
  }
  const input = parsed.positionals[0];
  if (parsed.positionals.length !== 1 || !input)
    throw new Error("Provide exactly one HTML path; see --help");
  if (parsed.values.video && !parsed.values.clips)
    throw new Error("--video requires --clips");
  if (parsed.values.clips && parsed.values.check)
    throw new Error("--clips cannot be combined with --check");
  const inputPath = resolve(input);
  const outputPath = resolve(parsed.values.output ?? inputPath);
  if (!inputPath.endsWith(".html") || !outputPath.endsWith(".html"))
    throw new Error("Input and output must be .html files");
  const recipeTemplatePath = new URL(
    "../../../.github/skills/create-recipe/assets/recipe-template.html",
    import.meta.url,
  );
  const inputHtml = await Bun.file(inputPath).text();
  const isIndex = /<script\b[^>]*\sid\s*=\s*(["'])index-data\1(?:\s|>)/i.test(
    inputHtml,
  );
  if (isIndex && parsed.values.clips)
    throw new Error("Step clips require a recipe, not the index");
  const indexTemplatePath = new URL(
    "../assets/index-template.html",
    import.meta.url,
  );
  const protectedPaths = [
    fileURLToPath(recipeTemplatePath),
    fileURLToPath(indexTemplatePath),
    fileURLToPath(
      new URL("../../../docs/recipe-template.html", import.meta.url),
    ),
  ].map((path) => resolve(path).toLowerCase());
  if (
    [inputPath, outputPath].some((path) =>
      protectedPaths.includes(path.toLowerCase()),
    )
  )
    throw new Error(
      "Copy the template before rendering; never overwrite a template",
    );
  if (
    inputPath !== outputPath &&
    !parsed.values.check &&
    (await Bun.file(outputPath).exists())
  )
    throw new Error(
      "Output already exists; edit its JSON and render that file in place instead",
    );
  const existingLocale = inputHtml.match(/<html\b[^>]*\blang="([^"]+)"/i)?.[1];
  const locale =
    parsed.values.locale ??
    (existingLocale?.includes("{{") ? undefined : existingLocale);
  let temporaryDirectory: string | undefined;
  let rendered: string;
  try {
    let sourcePath = inputPath;
    if (parsed.values.clips) {
      let data = extractRecipe(inputHtml);
      const plan: unknown = await Bun.file(resolve(parsed.values.clips)).json();
      data = await createNativeClips(data, plan, parsed.values.video);
      temporaryDirectory = await mkdtemp(join(tmpdir(), "recipe-clips-page-"));
      sourcePath = join(temporaryDirectory, "recipe.html");
      const script = recipeDataScript(inputHtml);
      await Bun.write(
        sourcePath,
        inputHtml.replace(
          script.whole,
          () =>
            `<script type="application/json" id="recipe-data">\n${serializeRecipe(data)}\n</script>`,
        ),
      );
    }
    const [page] = await buildPages(sourcePath, locale);
    if (!page) throw new Error("Astro did not generate the requested page");
    rendered = page.html;
  } finally {
    if (temporaryDirectory)
      await rm(temporaryDirectory, { recursive: true, force: true });
  }
  if (parsed.values.check) {
    const existing = await Bun.file(outputPath).text();
    if (existing.replace(/\r\n/g, "\n") !== rendered.replace(/\r\n/g, "\n"))
      throw new Error(`${outputPath} differs from its JSON; regenerate it`);
    console.log(
      `${isIndex ? "Index" : "Recipe"} JSON and static HTML are consistent.`,
    );
    return;
  }
  await writeHtml(outputPath, rendered);
  console.log(`Rendered ${outputPath}`);
}

if (import.meta.main) {
  try {
    await runCli(process.argv.slice(2));
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "HTML rendering failed",
    );
    process.exitCode = 1;
  }
}
