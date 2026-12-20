# Recipe pages

This repository contains recipes as standalone HTML files. Given a recipe URL,
extract the recipe into a clean page, not a copy of the publisher's website.

## Files and workflow

- Start from `.github\skills\create-recipe\assets\recipe-template.html`, the
  canonical template bundled with the recipe skill. Keep
  `docs\recipe-template.html` as an identical reference copy whenever the
  template changes. Use `mushroom-cannelloni.html` as a completed design example.
- Save each finished recipe in the repository root with a descriptive,
  lowercase, hyphen-separated English filename, such as `mushroom-cannelloni.html`.
- Keep each recipe in one file: inline CSS, minimal inline JavaScript only when
  needed, and embedded media. Astro is authoring-only in `tools\recipes`; do not
  add a browser framework, viewing/deployment build step, external fonts, CDN
  assets, or separate published assets.
- For new pages, edit the template's embedded `recipe-data` JSON and generate
  static HTML with `tools\recipes` as documented in its README. Keep stable IDs,
  locale-specific text/UI labels and shared facts in JSON; do not hand-edit
  generated markup. Astro components in `tools\recipes\site` own the markup;
  the bundled templates supply recipe starter data and shared styles. Finished
  pages must remain readable/printable without JavaScript, Node.js or Bun.
  Root pages' embedded JSON is the authoring source; do not maintain unused JSON
  mirrors.
- Replace all `{{PLACEHOLDERS}}` and remove template notes and unused sections.
  The template itself intentionally keeps its placeholders.
- Add each new recipe to `index.html` and the recipe table in `README.md`.
- The index is also JSON-backed: edit its `index-data` entries, including
  ingredient search keywords. Regenerate with
  `npm run build` from the repository root (requires Bun, Node.js 24 LTS and
  installed `tools\recipes` dependencies). This regenerates all root pages;
  `npm run build -- --check` detects stale output without writing.
  Astro generates both cards and quick-navigation links; keep search
  entirely client-side and all links usable without scripts.
  Use `IndexPage.astro`'s processed script, rendered card text and localized
  `data-search-keywords`; do not duplicate visible search text, serialize
  functions or parse `index-data` in the browser.
- The `.github\skills\create-recipe\SKILL.md` skill describes the URL-to-page
  workflow and reuses these guidelines and the template.
- For remote video recipes, use `create-recipe-from-video` to extract verified
  content, then hand it to `create-recipe` for HTML generation and validation.
- Do not modify existing recipes unless requested.
- Preserve the current UI and functionality when cleaning up. Do not add
  compatibility shims or migrations for retired internal formats or storage
  keys unless explicitly requested. Keep user-visible accessibility and offline
  fallbacks.

## Repository tools

- Use the `bun-js` skill for JavaScript/TypeScript tooling, including future
  grocery-store evaluation adapters. Keep tool packages separate from recipe
  HTML; Bun and tool dependencies must not become requirements for viewing,
  printing, or publishing the standalone recipes.
- Verify upstream licenses and permitted access before reusing store tools.
  Default to read-only evaluation; live cart changes require explicit approval.
- Shopping tools live in `tools\shopping`; use its shared `StoreAdapter`,
  bounded HTTP client and per-store result/error contract. Keep offline adapter
  tests and source/license evidence with each integration. Run its test,
  typecheck and format-check scripts without rewriting recipe HTML.

## Recipe content

- Preserve the source language. Use `lang="he"` and `dir="rtl"` for Hebrew;
  update both attributes appropriately for other languages.
- Include the title, a short description, available preparation details, grouped
  ingredients, ordered instructions, and a linked source credit with the author
  when available.
- Preserve quantities, units, ingredient alternatives, temperatures, times, and
  the order of instructions. Lightly rephrase instructions without changing
  their meaning.
- Include servings, difficulty, dietary labels, and overall recipe timing only
  when supported by the source. Omit unknown fields rather than guessing. Do not
  derive kosher or allergy claims from the ingredients.
- Show a duration in minutes beside every numbered preparation step. Preserve
  source-provided durations and ranges. When a step has no stated duration, add
  a reasonable estimate, explicitly labeled as estimated in the recipe's language
  (for example, `זמן משוער: 5 דקות`). Use ranges when appropriate rather than
  implying false precision.
- Step durations should cover the full step, including baking or waiting; make
  active versus passive time clear when useful. Do not change the source's
  overall timing to match estimates or sum overlapping steps as sequential time.
- Do not invent tips, missing steps, conversions, or ingredient package sizes.
  If essential content cannot be retrieved, explain the blocker instead of
  making up a recipe.
- Exclude ads, navigation, comments, related articles, newsletter prompts, and
  unrelated publisher content.

## Visual design

- Every page uses the shared `Page.astro` layout and `SiteHeader.astro`.
  Recipe headers include a localized `backToCatalog` link to `index.html`;
  every page has the shared `darkMode` toggle. Keep both labels in locale UI JSON.
- Keep shared light/dark tokens in `tools\recipes\site\styles\theme.css`.
  Keep shared box sizing, hidden-element and link rules and print-root overrides
  there too; templates own only page-specific styles.
  Use BWS Astro UI's `ThemeScript` in the head with `defaultTheme="system"` and
  its `bws-astro-ui/theme` helpers, not a custom theme engine. The library uses
  localStorage key `theme`; do not migrate obsolete preference keys.
  Keep only accessibility, storage
  diagnostics and history glue in `ThemeToggle.astro`. Inline the library code
  for offline use and retain its MIT notice in generated pages. Always print
  light; blocked storage must not break reading or theme controls.

- Use the template's warm off-white background, cream card, muted olive accents,
  terracotta step numbers, generous spacing, and rounded corners.
- Keep the page centered with a maximum width around 1100px and use system fonts.
- On desktop, pair the title and introduction with a large dish photo. Follow
  with a compact facts strip and a two-column recipe: a tinted ingredients card
  and clearly separated, numbered preparation steps.
- On mobile, stack the hero photo, introduction, facts, ingredients, and steps.
  Keep text readable, buttons at least 44px tall, and prevent horizontal overflow.
- Use logical CSS properties such as `margin-inline` and `padding-inline-start`
  so the layout supports both RTL and LTR.
- In RTL text, isolate numeric ranges, mixed fractions, and dimensions with
  `<bdi dir="ltr">` so their visual order stays correct without changing the
  ingredient text copied to the clipboard.
- Include a jump-to-recipe link, a print button, and a "Copy ingredients" button
  next to the ingredient list, with labels in the recipe's language.
- Copy only ingredient group headings and ingredient lines, preserving their
  order, quantities, units, and alternatives as plain text. Show accessible
  success feedback only after copying succeeds. If clipboard access is blocked
  or unavailable (including local-file use), show a selectable ingredient list
  for manual copying and a clear message; never silently fail.
- Hide copy controls, feedback, and manual-copy fields when printing. Avoid
  other unnecessary interactions or decorative sections.
- `CopyIngredients.astro` and `PrintButton.astro` own their controls and normal
  Astro-processed TypeScript scripts. Keep the emitted modules inline for
  offline use, pass copy feedback through escaped data attributes, and do not
  serialize functions, add inline event attributes or parse recipe JSON at runtime.
  Builds enforce the runtime boundary before writing output; keep script limits
  in `tools\recipes\src\browser-boundary.ts` and the browser suite aligned.
- Render ingredient offers with `OfferDetails.astro` using native
  `<details>/<summary>`, including nested provenance details and normal product
  links. Shopping disclosures and the price switch must work offline without
  JavaScript; keep offer titles out of ingredient-copy heading selectors.
  Remove unused UI labels from the JSON and schema when their controls are
  removed.

## Images and videos

- Prefer relevant media from the recipe source. Preserve proportions, provide
  descriptive alt text, and show photographer/publisher credits when available.
- Embed photos as valid `data:image/...;base64,...` URLs so the saved HTML works
  offline. Do not leave temporary image files in the repository.
- Use one hero photo. Include the optional gallery only when there are additional
  useful source images, such as preparation steps; do not duplicate the hero or
  add unrelated stock/generated photos.
- Include video only when useful and available from the source. Use a native
  `<video controls preload="none" playsinline>` with a poster, an accurate
  accessible label, and captions when available. Never autoplay.
  Keep native players within the viewport height and use `object-fit: contain`
  so portrait reels retain their proportions and their controls fit on screen.
  `NativeVideo.astro` owns native players and captions for both full videos and
  step clips; keep common sizing/containment in the template and only step-specific
  overrides in `nativeClipStyles`.
- Embed small video files and captions when practical. Ask before downloading or
  embedding large videos. If a video cannot be embedded, use a clearly labeled
  source-video link that notes it requires internet, or omit the optional section.
  Do not bypass access restrictions. YouTube step demonstrations may use the
  shared renderer's per-step `youtube-nocookie.com` iframes, without
  autoplay or an external player API. Keep other third-party iframes out.
- Video-derived steps must carry verified source-video time ranges and evidence
  separately from cooking durations. For YouTube, provide the video ID and
  duration plus every step's `videoRange` in JSON; never guess missing mappings.
  Embed an actual player beside each step on desktop and below its text on
  mobile, with that step's absolute `start` and `end` seconds. Use native lazy
  loading, not link buttons or a shared selectable sidebar. Embed markup must
  not depend on recipe JavaScript; retain small source links for blocked players.
  Explain that internet is required and source links enforce only the start.
  Hide the players and their captions in print.
- For Instagram and other native-video sources, generate physically trimmed
  MP4 clips with `tools\recipes` (`--clips`, optionally `--video`), not six copies
  of the full reel or JavaScript-only playback limits. Persist verified original
  ranges/evidence, source duration and each clip/poster in JSON; place one native
  player beside/below its own step. Clips work offline without JavaScript.
  Preserve/rebase available captions and retain the original public source link,
  never a fabricated Instagram timestamp URL. If only an edited transition or
  finished result is shown, say so in a visible clip note; never imply an unseen
  action was demonstrated or replace cooking minutes with clip seconds.
- Remove all media placeholders from finished pages. If no suitable photo is
  available, use a text-only hero; never ship broken URLs or fake media controls.

## Accessibility and printing

- Use semantic `main`, `article`, `header`, `section`, `figure`, and `footer`
  elements, one `h1`, meaningful heading order, ingredient lists, and ordered steps.
- Give buttons accessible names, keep keyboard focus visible, maintain readable
  contrast, and mark decorative SVGs `aria-hidden="true"`.
- Include print styles: white background, compact spacing, no action controls or
  video/gallery, readable recipe text, and no clipped or split individual steps
  where practical. Keep the source credit visible.
- If adding scripts, keep them self-contained. No analytics, tracking, cookies,
  or persistence unless explicitly requested.

## Before finishing

- Compare the finished page against the source: ingredient amounts, alternatives,
  preparation steps, temperatures, and timing must still match.
- Check HTML structure, unique IDs, working jump links, and valid embedded media.
- Open the result in a browser at desktop and mobile widths. Verify the photo
  loads, text is not clipped, there is no horizontal overflow, and printing works.
- Verify ingredient copying preserves groups and amounts, excludes controls and
  preparation steps, and provides a manual-copy fallback when copying fails.
- Check every numbered step has a readable minutes label on screen and in print,
  source timings are unchanged, and inferred durations are clearly estimates.
- Confirm no unfilled placeholders, unnecessary external dependencies, or
  temporary artifacts remain. Preserve unrelated files.
- Follow `.github\copilot-instructions.md` to persist any durable learnings,
  commit completed task changes, push, and verify publication when applicable.
- Verify Pages publication using a successful `pages build and deployment`
  Actions run for the pushed commit and the affected live URLs. The legacy
  `pages/builds/latest` API can still report an older commit after deployment;
  do not rely on that endpoint alone.
