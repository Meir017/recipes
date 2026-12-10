# Recipes

A collection of recipes as clean, standalone HTML pages. Each recipe includes
ingredients, preparation steps, source attribution, and embedded photos when
available, with a responsive layout and print-friendly styling.

**Browse:** [meir017.github.io/recipes](https://meir017.github.io/recipes/)

## Recipes

| Recipe | Page |
| --- | --- |
| אורז עם פטריות וערמונים בתנור / Baked rice with mushrooms and chestnuts | [View recipe](https://meir017.github.io/recipes/baked-rice-mushrooms-chestnuts.html) |
| קנלוני פטריות / Mushroom cannelloni | [View recipe](https://meir017.github.io/recipes/mushroom-cannelloni.html) |

## Local use

Open `index.html` or any recipe HTML file directly in your browser. Recipe pages
work offline, including their embedded images. Original-source links and any
explicitly linked external videos require internet access.

No installation, build tools, or server are needed.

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

To add a recipe manually:

1. Provide the original recipe URL, or copy `docs\recipe-template.html` to a
   descriptive, lowercase, hyphen-separated HTML filename in the repository root.
2. Follow [AGENTS.md](AGENTS.md) for content fidelity, design, accessibility,
   embedded media, and printing.
3. Replace all template placeholders and remove unused media sections. Preserve
   the source language and credit the original author and media creators.
4. Check the page on desktop and mobile, then add its link to `index.html` and
   the recipe table above.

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
