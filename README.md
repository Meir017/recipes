# Recipes

A collection of recipes as clean, standalone HTML pages. Each recipe includes
ingredients, preparation steps, source attribution, and embedded photos when
available, with a responsive layout and print-friendly styling.

**Browse:** [meir017.github.io/recipes](https://meir017.github.io/recipes/)

## Recipes

| Recipe | Page |
| --- | --- |
| שווארמה עגל ביתית / Homemade veal shawarma | [View recipe](https://meir017.github.io/recipes/homemade-veal-shawarma.html) |
| פרגיות עם פטריות ובצל ברוטב סילאן / Chicken thighs with mushrooms and silan | [View recipe](https://meir017.github.io/recipes/chicken-thighs-mushrooms-silan.html) |
| 3 מאפים מבצק יוגורט / Three yogurt-dough pastries | [View recipe](https://meir017.github.io/recipes/yogurt-dough-three-pastries.html) |
| עוגיות חמאת בוטנים של עומר נאטורה / Peanut butter cookies | [View recipe](https://meir017.github.io/recipes/gluten-free-peanut-butter-cookies.html) |
| בראוניז רכים ונימוחים ללא גלוטן / Gluten-free brownies | [View recipe](https://meir017.github.io/recipes/gluten-free-brownies.html) |
| לחמניות גבינה הכי רכות בעולם / Soft cheese rolls | [View recipe](https://meir017.github.io/recipes/soft-cheese-rolls.html) |
| פיצה מבצק טונה / Tuna crust pizza | [View recipe](https://meir017.github.io/recipes/tuna-crust-pizza.html) |
| סושי ביתי / Homemade sushi: maki, inside-out and fried rolls | [View recipe](https://meir017.github.io/recipes/homemade-sushi.html) |
| בלונדיז חמאה חומה ושוקולד צ'יפס / Brown butter chocolate chip blondies | [View recipe](https://meir017.github.io/recipes/brown-butter-chocolate-chip-blondies.html) |
| אורז עם פטריות וערמונים בתנור / Baked rice with mushrooms and chestnuts | [View recipe](https://meir017.github.io/recipes/baked-rice-mushrooms-chestnuts.html) |
| קנלוני פטריות / Mushroom cannelloni | [View recipe](https://meir017.github.io/recipes/mushroom-cannelloni.html) |
| פנקייק בננה / Banana pancakes | [View recipe](https://meir017.github.io/recipes/banana-pancakes.html) |

## Local use

Open `index.html` or any recipe HTML file directly in your browser. Recipe pages
work offline, including their embedded images. Original-source links and any
explicitly linked external videos require internet access.
Recipes with verified step-video ranges put a player beside every step,
stacked below that step's text on mobile. YouTube players load lazily and require
internet; fallback links open YouTube at the start, without enforcing the end.
Native clips, including the Instagram chicken recipe, are physically trimmed,
embedded MP4s with their own posters: they play and stop at their boundaries
offline, even without JavaScript. Their labels show original-video ranges;
source links open the original reel, not a timestamped selection.
No player autoplays. Notes distinguish edited transitions or finished results
from actions that were not filmed.
Cooking times remain separate from video timestamps. Players and their captions
are omitted from print.

No installation, build tools, or server are needed.

The index has quick-navigation links and a search bar for recipe names,
descriptions and ingredients. Search filters the cards and navigation entirely
in your browser, including offline; it makes no requests or saved searches.
On mobile, quick navigation can be expanded above the results.

Every recipe has a “Back to catalog” link that also works offline. The catalog
and recipes share a sun/moon theme toggle and follow the device color scheme,
including without JavaScript. Explicit theme choices are saved in browser local
storage and restored across navigation and reloads. If storage is blocked, the
toggle still works for the current page; a warning is logged. File-URL storage
sharing depends on the browser. Printing always uses the light palette.

Recipes with shopping data start with prices hidden. Use the price switch to
reveal store links and partial costs without hiding ingredients or preparation.
The switch works without JavaScript; opening store links requires internet.
Activate a store badge to expand product details in place; expand “More details”
for matching notes and price provenance. Both disclosures work offline without
JavaScript. Product links inside open the store website in a new tab.

## Authoring with Astro

The index and all recipes are generated with Astro components while keeping
their existing `.html` URLs and embedded JSON as the editable content source.
Astro runs only during authoring; the committed pages remain standalone files.
GitHub Pages still publishes the repository root without an Astro deployment build.

With Node.js 24 LTS and Bun installed, run from the repository root:

```powershell
bun install --cwd tools\recipes --frozen-lockfile
npm run build
npm run dev
```

The build regenerates all root pages from their `index-data`/`recipe-data`
JSON using components in `tools\recipes\site`. The dev command starts an
optional Astro preview for authoring; opening the HTML directly still works.
Use `npm run build -- --check` to check for stale output without writing.
See the [authoring guide](tools/recipes/README.md) for single-page generation,
component and offline-browser tests.

## Adding a recipe

With Copilot CLI, use the repository's
[`create-recipe` skill](.github/skills/create-recipe/SKILL.md):

```text
/create-recipe https://example.com/recipe
```

The skill extracts the source recipe, builds a standalone page from its
[bundled HTML template](.github/skills/create-recipe/assets/recipe-template.html),
embeds available photos, and updates the recipe index and this README. An
identical reference copy of the template is available in
[`docs`](docs/recipe-template.html).

For a cooking video URL, use the
[`create-recipe-from-video` skill](.github/skills/create-recipe-from-video/SKILL.md):

```text
/create-recipe-from-video https://www.youtube.com/watch?v=VIDEO_ID
```

It extracts the recipe from the creator's description, linked recipe, captions,
and any necessary media inspection, then hands verified content to
`create-recipe` for the same HTML and registration workflow. Extraction may use
`yt-dlp` (preferred), `youtube-dl`, `ffmpeg`, and `ffprobe`; these are authoring
tools, not dependencies for viewing the site. Missing or conflicting essential
details require clarification rather than guesses. Large video downloads or
embeddings require approval; otherwise the page can link to the source video.
The handoff maps each preparation step to a verified start/end range in the
original video, with evidence; missing ranges require clarification, not guesses.
For permitted small native videos, the authoring renderer can trim and embed
each verified range with `ffmpeg`/`ffprobe`; see its
[native clip workflow](tools/recipes/README.md#native-step-clips).

To add a recipe manually:

1. Provide the original recipe URL, or copy `docs\recipe-template.html` to a
   descriptive, lowercase, hyphen-separated HTML filename in the repository root.
2. Follow [AGENTS.md](AGENTS.md) for content fidelity, design, accessibility,
   embedded media, and printing.
3. Fill in the template's embedded `recipe-data` JSON, preserving the source
   language and credits. Use the [authoring renderer](tools/recipes/README.md)
   to generate static HTML; omit unknown facts and unused media in the data.
   Localized text/UI labels are separate from shared quantities and stable IDs,
   ready for future author-supplied translations.
4. Check the page on desktop and mobile, with and without JavaScript, then add
   its entry to `index.html`'s `index-data` JSON and the recipe table above.
   Include ingredient search keywords and regenerate the index with the same
   authoring renderer; its sidebar and cards come from that one object.

All recipe pages use JSON-backed authoring. Edit the embedded data and regenerate
rather than editing the derived HTML. This is an authoring tool only: the published site and saved
recipes still need no installation or build. The authoring tests check every
recipe against the shared template.

## Writing repository tools

Use the [`bun-js` skill](.github/skills/bun-js/SKILL.md) when writing JavaScript
or TypeScript CLI tools, HTTP clients, or grocery-store price adapters:

```text
/bun-js Build a read-only product-search tool for a selected store
```

The skill covers Bun setup, strict TypeScript, native APIs, dependency locking,
offline tests, and responsible study of existing store integrations. It links
to Bun's official documentation and requires checking features against the
installed version. The skill provides authoring guidance for tools such as the
shopping package below.
Bun is only for authoring tools; browsing recipes still requires no installation.

The [shopping tools](tools/shopping/README.md) now provide a shared store adapter
interface and read-only multi-store product-search CLI. Store configuration,
source provenance and limitations are documented with the package; no cart
changes or checkout are automated.

## Publishing

GitHub Pages publishes directly from the **root of the `main` branch**. Changes
pushed to `main` are deployed automatically; no custom build workflow is needed.
The `.nojekyll` file keeps the site as plain static files.

To configure this manually, open **Settings > Pages > Build and deployment**,
choose **Deploy from a branch**, select **main** and **/ (root)**, then save.

## Sources and credits

Each recipe links to its original source and includes available author and photo
credits. Original recipes and media belong to their respective creators; this
repository does not claim ownership of them or grant rights to reuse them.
