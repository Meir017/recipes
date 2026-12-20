# Astro and JSON-backed recipe authoring

The embedded `<script type="application/json" id="recipe-data">` is the editable
source for recipe pages. Astro components generate static HTML, inline
styles and small progressive-enhancement scripts from it, orchestrated by Bun.
**Reading, printing
and publishing the finished HTML require no Bun, dependencies, server or build.**
The native price switch defaults off for a clean recipe view. It reveals store
badges and partial costs without hiding ingredients or preparation, including
without JavaScript. Store badges are native disclosures with normal product
links inside; only ingredient copying needs JavaScript. The switch does not
save a preference.

All current recipe pages use this format. `mushroom-cannelloni.html` is the
complete example. `bun run test` checks every root page against its embedded
data and compiled Astro components.

## Architecture

`site\pages\[...page].astro` generates the index and existing `.html` recipe
routes. `site\components` owns the markup; `site\layouts\Page.astro` embeds
styles and validated data. `CopyIngredients.astro` and `PrintButton.astro` own
their markup and standard Astro-processed TypeScript scripts. Astro inlines
these small modules, preserving offline/file-URL use without imported assets.
Module execution waits for the document to be parsed before showing controls.
Copy feedback and catalog search metadata are supplied through escaped data
attributes. Browser controls do not parse the embedded authoring JSON or
serialize functions with `toString()`.
There are no hydrated islands, client router or external stylesheet/script assets.
The recipe template supplies starter JSON and base CSS; `assets\index-template.html`
supplies index CSS. Edit components for layout changes, not generated root markup.
Keep the canonical recipe template and its `docs` copy identical when changing CSS.
`Page.astro` also composes `SiteHeader.astro`: recipes get a localized catalog
link to `index.html`, and every page gets the same theme toggle. Shared palette
and header styles live in `site\styles\theme.css`, imported as raw text and
embedded in the HTML. [BWS Astro UI's theme API](https://astro-ui.banachwebsolutions.com/guides/themes/)
provides the head `ThemeScript` (`defaultTheme="system"`) and the
`setTheme`, `toggleTheme` and resolved-theme helpers. Its pinned authoring-only
package is MIT-licensed; generated pages retain the notice. Import the component
directly from `bws-astro-ui/components/ThemeScript.astro`, avoiding unrelated UI
components and styles. No Tailwind build or library stylesheet is needed.
The library still emits inline JavaScript: static HTML cannot remember browser
preferences without it. `ThemePreference.astro` migrates valid `recipes:theme`
choices to the library's `theme` localStorage key before restoration and rejects
invalid values. New choices use only the library key. Without a saved choice,
system changes remain live through CSS. `ThemeToggle.astro` uses library helpers
and keeps only accessible-state synchronization, storage diagnostics and
browser-history restoration. Blocked storage logs a warning and leaves the toggle functional;
cross-file persistence for `file:` URLs is browser-dependent. No client router
or external JavaScript is needed. Recipe locales require `darkMode` and
`backToCatalog` UI labels; index locales retain their existing `darkMode` label.

The full-site command validates filename/recipe-ID agreement and complete index
registration, builds into a temporary directory, verifies unchanged JSON and
standalone output, then atomically replaces each root HTML file. GitHub Pages
continues publishing those committed files; no publishing settings are changed.
Development output is not the offline artifact: use the root HTML after `build`.

### Extracted content

`site\content\recipes\<recipe-id>.json` contains a lossless copy of each recipe's
embedded data; `site\content\index.json` contains the index data. These files are
not wired into Astro yet: root HTML remains the authoring/build source. Until
the loader switches to JSON, keep both copies identical when changing content.
`src\content.test.ts` validates the extracted files, checks complete coverage,
and compares every field and embedded media payload against the HTML.

## Index, navigation and offline search

`index.html` has its own `index-data` JSON, not recipe data. Edit its ordered
`recipes` entries (stable file `id`, localized `title`, `description`, `details`
and ingredient `keywords`), then run `bun run render ..\..\index.html`.
The shared CLI detects the data block and chooses the Astro index component.
Use `--check` to detect stale generated markup.

From the repository root, `npm run build` regenerates every root page;
`npm run build -- --check` validates without writing. Authoring requires Bun,
Node.js 24 LTS (Astro's minimum is 22.23.4), and this package's dependencies.
Install them here with `bun install --frozen-lockfile`; the root has no dependencies.

The renderer generates both cards and sidebar links as static HTML. The browser
filters both lists locally across titles, descriptions, details, keywords and
file slugs; all search terms must match. Search ignores case, diacritics and
apostrophe variants. No fetching, storage, server or deployment build is used.
`IndexPage.astro` runs a normal Astro-processed inline module. Search text is
read from the existing title, description and details markup, with only hidden
ingredient keywords in `data-search-keywords` once per card. The localized count
pattern uses `data-results-label`; navigation rows share matched recipe IDs.
Search never duplicates visible text or parses the image-bearing `index-data`
authoring block.
The sidebar is sticky on desktop and a native expandable panel on mobile.
Without JavaScript, the search controls stay hidden and all recipe links work.
Printing includes the full collection even when a search is active.

Every page follows the device color scheme, including without JavaScript. Its
48px sun/moon button saves an explicit light/dark choice across navigation and
reloads when browser storage is available. Printing always uses the light palette
without changing the saved choice. Keep its localized `darkMode`
label fixed and expose the current dark state with `aria-pressed`, following the
[WAI-ARIA toggle-button pattern](https://www.w3.org/WAI/ARIA/apg/patterns/button/).
The moon offers dark mode and the sun offers light mode, using inline decorative
SVGs as in [web.dev's theme-switch guidance](https://web.dev/articles/building/a-theme-switch-component).

Index text and UI labels follow the recipe locale-map convention; every declared
locale must be complete. Add new recipes to the index JSON and the root README,
not directly to its generated lists. Tests check that the index registers every
root recipe exactly once, as well as deterministic rendering and search behavior.

An entry's optional `image` uses the recipe `hero` image contract: embedded raster
`src`, intrinsic `width`/`height`, localized `alt` and optional `credit`. Use a
small thumbnail of that recipe's source photo (at most 480px on the longest
edge), retaining its alt text and credit. The renderer reuses it in the card and
quick-navigation menu, with no network fetches or JavaScript needed. Omit `image`
when no suitable source photo exists; text-only entries remain supported.

## Commands

From this directory, using Node.js 24 LTS and the pinned Bun version in `package.json`:

```powershell
bun install --frozen-lockfile
bun run render ..\..\mushroom-cannelloni.html
bun run render ..\..\mushroom-cannelloni.html --check
bun run build --check
bun run test
bun run test:browser
bun run typecheck
bun run format:check
```

`bun run dev` starts Astro's development server at the printed `/recipes` URL.
Component tests use Vitest and Astro's Container API; Bun covers data validation,
the CLI, full-site determinism and native-clip authoring. Playwright opens the
committed root HTML offline at desktop/mobile sizes, including image/video
decoding, printing, no-JavaScript access, search, dark mode and clipboard fallback.
Windows tests use installed Chrome. On Linux, install the pinned test browser
once with `bun run playwright install --with-deps chromium` (CI does this).

### Browser JavaScript boundary

Every build and single-page render validates the emitted HTML with Bun's
HTMLRewriter before writing any output. The browser suite independently checks
the parsed DOM. Both exclude the embedded JSON data block from executable-script
budgets. These budgets are ceilings, so removing JavaScript does not require
relaxing the checks:

| Page    | Inline executable scripts | Script bytes (UTF-8, uncompressed) | Inline event handlers |
| ------- | ------------------------- | ---------------------------------- | --------------------- |
| Recipe  | At most 5                 | At most 4,785                      | None                  |
| Catalog | At most 4                 | At most 5,947                      | None                  |

Recipe scripts cover shared theme persistence, ingredient copying and printing;
the catalog uses theme persistence and search/navigation.
These measured ceilings include the upstream head script, legacy preference
migration and the library-backed toggle module; the remaining recipe controls
are unchanged. Catalog search uses the processed metadata-driven module.
Each page also has one non-executable `application/json` data block, excluded
from the byte budget. External script assets, hydrated islands and
`javascript:` links are not allowed.

Keep the existing browser regressions when replacing scripted UI with native
HTML: grouped ingredient copying with blocked/unavailable clipboard fallback,
print invocation, theme persistence, and readable offline/no-JavaScript content.
No-JavaScript printing must retain ingredients, preparation and source credit.
Recipe scripts must not read `recipe-data` or parse JSON; browser regressions
also remove the data block before initialization to verify action independence.
`src\browser-boundary.test.ts` exercises rejected output, including script-count
and UTF-8 byte overruns, inline handlers, external assets and recipe JSON access.
Keep build-time and browser limits aligned when intentionally changing a budget.

For a new recipe, copy
`..\..\.github\skills\create-recipe\assets\recipe-template.html` to a new root
HTML file. Edit only its `recipe-data` object, then run `render` on the copy.
Replace every data placeholder, including the numeric step durations (use JSON
numbers, not quoted strings). Omit unsupported optional facts and media rather
than guessing them. Astro ignores the starter template's markup tokens and generates the page.
Keep `..\..\docs\recipe-template.html` identical to the canonical template.

Rendering defaults to the input page's language, or `defaultLocale` for a fresh
template. `--locale en` selects another **complete, author-supplied** translation;
`--output ..\..\recipe-en.html` writes a new file without changing the input.
Existing output files cannot be overwritten through `--output`: edit and render
that file in place instead. Template files are protected. Validation finishes
before an atomic replacement, and errors exit nonzero without changing the input.

`--check` does not write. It detects stale markup, styles and interaction code.
Direct edits to generated HTML will be replaced; change JSON content, Astro
components or the shared template CSS instead. The renderer makes no network requests and performs
no shopping lookups, cart actions, commits or publishing.

## Data contract

[`src/types.ts`](src/types.ts) defines schema version 1; runtime validation reports
field paths for malformed data, unknown fields, placeholders and broken links
between ingredient/offer/cost IDs. Values are plain text, never authored HTML.
HTML and embedded JSON are escaped, including script-closing text.

| Field                           | Authoring rules                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `schemaVersion`           | Stable lowercase recipe slug; currently version `1`.                                                                                                                                                                                                                                                                                                                                                                                                          |
| `defaultLocale`, `locales`      | BCP 47 language tags, each with `dir` and complete `ui` labels. Single-brace UI arguments such as `{store}` and `{price}` are expanded by the renderer.                                                                                                                                                                                                                                                                                                       |
| Localized text                  | Objects such as `{"he":"קנלוני פטריות"}`. Includes titles, ingredient/step text, facts, credits, product descriptions and labels. Every declared locale must be complete; no language fallback or automatic translation.                                                                                                                                                                                                                                      |
| `source`                        | Original HTTP(S) URL and optional localized author/publisher. Optional `label` preserves the linked source title, `note` preserves book or sponsorship attribution, and `references` holds additional `{url, label}` citations. Optional `archive` holds its URL and localized label.                                                                                                                                                                         |
| `hero`, `gallery`, `video`      | Optional media; use `gallery: []` when absent. Images contain embedded `src`, intrinsic dimensions, localized `alt` and optional credit. Raster image data URLs only. An embedded video needs a poster; optional captions are embedded WebVTT. Alternatively use `video.sourceUrl` for an explicitly internet-dependent link. Verify actual media decoding separately.                                                                                        |
| `facts`                         | Only source-supported localized label/value pairs; `[]` is valid.                                                                                                                                                                                                                                                                                                                                                                                             |
| `ingredientGroups`              | Stable group and ingredient IDs; localized text and optional headings. Each item has `offerIds: []` unless a product was verified. Optional `quantity` is `{amount, unit}` with positive amounts in `g`, `ml` or `unit`, not an inferred conversion.                                                                                                                                                                                                          |
| `steps`                         | Stable IDs, localized text and `timing: {min, max, estimated}` in minutes. Optional localized `section` starts a method variation. An exact localized `timing.label` can replace the numeric range for compound, optional, overlapping or open-ended waits; preserve the full minutes label rather than inventing a finite total. Localized `note` clarifies passive time; `sourceMinutes` records explicit source ranges. The renderer never infers timings. |
| `byline`, `introNotes`, `notes` | Optional localized original byline, introductory source caveats, and supplemental sections. Each notes section has a stable `id`, localized `title`, and localized `paragraphs` and `items` arrays. Keep storage advice, ingredient ambiguities and other source-supported notes; do not silently flatten method variations or omit provenance during migration.                                                                                              |
| `timingNote`                    | Optional localized explanation of step timing and overlap.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `shopping`                      | Optional verified authoring-time snapshot, described below. Never live APIs in recipe HTML.                                                                                                                                                                                                                                                                                                                                                                   |

Stable ingredient/step IDs, quantities, offers and cost inputs are shared across
languages; only localized text and UI labels change. Adding a locale does not
alter source facts or imply that a translation has been verified.

## YouTube step ranges

Opt in with verified metadata on the existing `video` object and a range for
**every** preparation step. Preserve the existing cooking-minute `timing`:

```json
{
  "video": {
    "label": { "en": "Original cooking video" },
    "sourceUrl": "https://www.youtube.com/watch?v=KCA7EBy1RAw",
    "youtube": { "id": "KCA7EBy1RAw", "durationSeconds": 2089 }
  },
  "steps": [
    {
      "id": "wash-rice",
      "text": { "en": "Wash the rice and optionally soak it." },
      "timing": {
        "label": {
          "en": "Estimated washing: 5 minutes; optional soak: at least 30 minutes"
        },
        "estimated": true
      },
      "videoRange": {
        "startSeconds": 58,
        "endSeconds": 143,
        "evidence": {
          "en": "Creator captions around 0:59–2:23: washing and optional soaking."
        }
      }
    }
  ]
}
```

This is a partial authoring example, not a complete recipe object. Source-video
offsets are integer seconds, with `0 <= startSeconds < endSeconds <= durationSeconds`.
Ranges may overlap or appear out of order. An enclosing range can include
intervening demonstrations; disclose that in its localized `evidence`. Never
derive a range from cooking times or treat clip length as cooking duration.
The video ID must match its public YouTube source URL. This iframe renderer
does not embed arbitrary providers; native sources use the workflow below.

Every declared locale needs these additional `ui` labels only when opted in:
`stepVideo` (accessible iframe title, using `{step}` and `{range}` and noting
internet is required), and `stepVideoFallback` (blocked-player source link;
note that it requires internet and does not enforce the end). The canonical
template includes Hebrew labels. Recipes without step clips remain unchanged.

The renderer emits an actual privacy-enhanced YouTube iframe beside **each**
step, stacked below that step's text on mobile. These are native lazy-loaded
embeds, not buttons, and need no recipe JavaScript, autoplay or YouTube API
script. `start` and `end` are both **absolute** source-video seconds, not a
duration; YouTube can seek to a nearby keyframe. Small timestamped source links
remain below the players and enforce only the start time. Offline, file-origin
restrictions, embedding-disabled videos or blocking can prevent playback; the
source link always remains available. Players and their captions are not
printed. The existing native embedded-video flow is unchanged.

## Native step clips

For a permitted small Instagram reel or another local native source, give every
step a verified original-video range in a separate JSON file keyed by its exact
stable ID:

```json
{
  "add-mushrooms": {
    "startSeconds": 17,
    "endSeconds": 20,
    "evidence": {
      "he": "Inspected source frames show adding and stirring mushrooms."
    },
    "note": {
      "he": "Optional visible explanation of an edited or unshown action."
    }
  }
}
```

This is a partial mapping example. Supply all steps, integer bounds and evidence
in every declared locale; unknown/missing IDs fail. Map from inspected frames or
captions, never from cooking minutes. A finished-result clip can accompany an
unfilmed action only with truthful evidence and a visible `note`. Do not claim
the clip demonstrates the unfilmed action.

Keep the original public `video.sourceUrl`, label and credit. In every locale,
add `nativeStepVideo` (accessible title using `{step}` and `{range}`) and
`nativeStepVideoFallback` (original-video link requiring internet). Both Hebrew
labels are in the canonical template. From this directory:

```powershell
bun run render ..\..\recipe.html --clips C:\Temp\recipe\ranges.json
# Or supply the local original MP4/WebM, especially when regenerating clips:
bun run render ..\..\recipe.html --clips C:\Temp\recipe\ranges.json --video C:\Temp\recipe\original.mp4
bun run render ..\..\recipe.html --check
```

The first command decodes an already embedded `video.src`; the second reads the
explicit local file. Neither fetches the reel URL or installs media tools.
Installed `ffmpeg` and `ffprobe` are required only for explicit `--clips`
authoring, not ordinary rendering, tests, viewing or publishing. `--video`
requires `--clips`; clipping cannot be combined with `--check` or an index page.
Generation completes before the CLI's atomic replacement; failures leave the
HTML unchanged and temporary media is removed.

The generator probes the actual source duration, validates every range, seeks
accurately and re-encodes H.264/AAC MP4s rather than keyframe stream-copying.
Each clip has its own first-frame JPEG poster. Input is capped at 64 MiB and all
new clips/posters together at 8 MiB; larger media needs a separate approved
workflow, not silent truncation. Each tool process has a two-minute deadline.

Finished JSON has `video.native: {durationSeconds}` plus every step's
`videoRange` and `videoClip: {src, poster, durationSeconds, captions?, note?}`.
The measured clip duration must match its source range within 0.1 seconds.
The full-video payload/poster is removed, avoiding redundant whole-reel copies.
Existing WebVTT captions are intersected with each range and rebased to clip
time; no-overlap tracks are omitted, malformed tracks fail, and timestamp maps
must be normalized first. Burned-in text is not an invented caption track.
Regeneration preserves existing clip captions for unchanged ranges. Changing a
captioned range requires restoring the original embedded source/poster and
`video.captions` first; otherwise it fails rather than dropping or mistiming captions.

The static renderer places a real `<video controls preload="none" playsinline>`
beside each step, below its text on mobile, with no autoplay or playback-limit
script. Physical trimming bounds seeking and playback offline and without
JavaScript. Labels/captions show original source offsets, not clip-local time
or cooking durations. The public source link opens the original video and does
not select a fabricated Instagram range. Players and captions stay out of print.
YouTube metadata and native metadata are mutually exclusive; ordinary recipes
and existing YouTube output remain unchanged. Verify real clip decoding and
boundaries in a browser separately from mocked authoring tests.

## Shopping and conservative costs

`shopping.stores` maps IDs to a localized name, official HTTPS `origin`, embedded
logo and localized pricing conditions. `shopping.offers` maps IDs to verified
products: store ID, localized name/package/detail, official product URL,
`currency: "ILS"`, integer `priceAgorot` (or `null`), `priceBasis`, `priceKind`,
optional verified package `quantity`, `observedOn` (`YYYY-MM-DD`),
`sourceUpdatedAt` and `storeId` (explicit `null` when unknown). Optional
`badgeLabel` distinguishes alternatives. The common localized `shopping.hint`
explains the links and matching limitations. Provenance shown in disclosures is
taken from each offer, not inferred from a different store's observation.

`OfferDetails.astro` renders each ingredient's offers at build time as native
`<details>/<summary>` controls. A second native disclosure holds longer notes
and provenance; product links remain ordinary HTTPS links inside each offer.
No positioning, hover, focus-management or disclosure JavaScript is shipped.
The controls expand in place on click/tap or Enter/Space, not on hover or Escape,
and stay usable offline without scripts. Expanded details fit the ingredient
column, inherit the shared theme and stay out of print. Offer titles must not
use ingredient-group headings: ingredient copying excludes all shopping text.

Costing is opt-in and deliberately supports only **partial consumed-quantity
subtotals**, never checkout baskets or a full recipe-price claim:

```json
{
  "kind": "partial",
  "basis": "consumption",
  "variants": [
    {
      "id": "white",
      "label": { "he": "עם גבינה לבנה" },
      "lines": [{ "ingredientId": "filling-cheese", "offerId": "white-cheese" }]
    }
  ],
  "notes": [{ "he": "יתר המרכיבים אינם נכללים בחישוב." }]
}
```

Put this object in `shopping.cost` only after verifying the selected matches and
quantities. Each variant selects one offer per included ingredient, and variants
must cover the same ingredient IDs. Only regular, known package prices with
matching explicit recipe/package units qualify. Each consumed cost is rounded
to integer agorot before summing. Missing/conditional prices, incompatible units,
unknown quantities and double-counted alternatives fail explicitly. Zero is a
valid verified price, never a substitute for missing data.

Document exclusions and whole-package/fulfillment limitations in localized
`notes`; the widget always labels the result partial. Verify store matches,
dates, quantity provenance, source fidelity, responsive layout, copying,
no-JavaScript reading and printing as required by `AGENTS.md`.
