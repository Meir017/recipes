import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { rename, rm } from "node:fs/promises";
import { extractRecipe } from "./data.ts";
import { renderRecipe } from "./render.ts";
import { extractIndex, renderIndex } from "./index.ts";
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
      "Usage: bun run render <page.html> [--locale <lang>] [--output <file.html>] [--check]\n       bun run render <recipe.html> --clips <ranges.json> [--video <local.mp4>]\n\nReads the embedded recipe-data or index-data JSON. By default regenerates the same file.\n--check validates and compares without writing.\n--clips explicitly generates bounded native step clips using ffmpeg/ffprobe and verified ranges; uses the embedded original video or --video. No downloads or publishing actions.",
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
  const templatePath = isIndex ? indexTemplatePath : recipeTemplatePath;
  const template = await Bun.file(templatePath).text();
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
  let rendered: string;
  if (isIndex)
    rendered = renderIndex(extractIndex(inputHtml), template, locale);
  else {
    let data = extractRecipe(inputHtml);
    if (parsed.values.clips) {
      const plan: unknown = await Bun.file(resolve(parsed.values.clips)).json();
      data = await createNativeClips(data, plan, parsed.values.video);
    }
    rendered = renderRecipe(data, template, locale);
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
  const temporary = `${outputPath}.${crypto.randomUUID()}.tmp`;
  try {
    await Bun.write(temporary, rendered);
    await rename(temporary, outputPath);
  } finally {
    await rm(temporary, { force: true });
  }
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
