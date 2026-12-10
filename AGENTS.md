# Recipe pages

This repository contains recipes as standalone HTML files. Given a recipe URL,
extract the recipe into a clean page, not a copy of the publisher's website.

## Files and workflow

- Start from `docs\recipe-template.html`. Use `mushroom-cannelloni.html` as a
  completed design example.
- Save each finished recipe in the repository root with a descriptive,
  lowercase, hyphen-separated English filename, such as `mushroom-cannelloni.html`.
- Keep each recipe in one file: inline CSS, minimal inline JavaScript only when
  needed, and embedded media. Do not add a framework, build step, external fonts,
  CDN assets, or separate asset files.
- Replace all `{{PLACEHOLDERS}}` and remove template notes and unused sections.
  The template itself intentionally keeps its placeholders.
- Add each new recipe to `index.html` and the recipe table in `README.md`.
- The `.github\skills\create-recipe\SKILL.md` skill describes the URL-to-page
  workflow and reuses these guidelines and the template.
- Do not modify existing recipes unless requested.

## Recipe content

- Preserve the source language. Use `lang="he"` and `dir="rtl"` for Hebrew;
  update both attributes appropriately for other languages.
- Include the title, a short description, available preparation details, grouped
  ingredients, ordered instructions, and a linked source credit with the author
  when available.
- Preserve quantities, units, ingredient alternatives, temperatures, times, and
  the order of instructions. Lightly rephrase instructions without changing
  their meaning.
- Include servings, difficulty, dietary labels, and timing only when supported
  by the source. Omit unknown fields rather than guessing. Do not derive kosher
  or allergy claims from the ingredients.
- Do not invent tips, missing steps, conversions, or ingredient package sizes.
  If essential content cannot be retrieved, explain the blocker instead of
  making up a recipe.
- Exclude ads, navigation, comments, related articles, newsletter prompts, and
  unrelated publisher content.

## Visual design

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
- Keep the page focused on the recipe. A jump-to-recipe link and a print button
  are sufficient; avoid unnecessary interactions or decorative sections.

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
- Embed small video files and captions when practical. Ask before downloading or
  embedding large videos. If a video cannot be embedded, use a clearly labeled
  source-video link that notes it requires internet, or omit the optional section.
  Do not bypass access restrictions or add third-party player iframes.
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
- Confirm no unfilled placeholders, unnecessary external dependencies, or
  temporary artifacts remain. Preserve unrelated files.
