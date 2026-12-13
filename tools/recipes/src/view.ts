import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repositoryRoot } from "./site-data.ts";
import { parseRecipe, text } from "./data.ts";
import { calculateCosts, consumedCost } from "./cost.ts";
import { richText } from "./render.ts";
import type { Ingredient, Localized } from "./types.ts";
import { nativeClipStyles, stepVideoStyles } from "./step-video.ts";

export function format(
  pattern: string,
  values: Record<string, string | number>,
) {
  return pattern.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`Missing label argument: ${key}`);
    return String(value);
  });
}

export function templateStyles(
  template: string,
  replacements: Record<string, string> = {},
) {
  const css = template.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  if (!css) throw new Error("Missing template styles");
  let result = css.replace(/\r\n/g, "\n");
  for (const [key, value] of Object.entries(replacements))
    result = result.replace(`{{${key}}}`, () => value);
  if (result.includes("{{")) throw new Error("Unfilled style placeholders");
  return result;
}

export function readTemplate(kind: "recipe" | "index") {
  return readFileSync(
    join(
      repositoryRoot,
      kind === "recipe"
        ? ".github/skills/create-recipe/assets/recipe-template.html"
        : "tools/recipes/assets/index-template.html",
    ),
    "utf8",
  );
}

export function recipeView(value: unknown, requestedLocale?: string) {
  const data = parseRecipe(value);
  const locale = requestedLocale ?? data.defaultLocale;
  const config = Object.hasOwn(data.locales, locale)
    ? data.locales[locale]
    : undefined;
  if (!config) throw new Error(`Unsupported locale: ${locale}`);
  const dir = config.dir;
  const local = (value: Localized) => text(value, locale);
  const rich = (value: string) => richText(value, dir);
  const t = (value: Localized) => rich(local(value));
  const ui = (key: string) => {
    const label = config.ui[key];
    if (label === undefined) throw new Error(`Missing UI label: ${key}`);
    return label;
  };
  const money = (agorot: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "ILS",
    }).format(agorot / 100);
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
  const amount = (ingredient: Ingredient) => {
    const q = ingredient.quantity;
    if (!q) throw new Error("Cannot display an unknown recipe quantity");
    return `${new Intl.NumberFormat(locale).format(q.amount)} ${ui(q.unit === "g" ? "unitG" : q.unit === "ml" ? "unitMl" : "unitUnit")}`;
  };
  const offer = (ingredient: Ingredient, id: string) => {
    const item = data.shopping?.offers[id];
    const store = item && data.shopping?.stores[item.store];
    if (!item || !store) throw new Error(`Unknown offer: ${id}`);
    const cost = consumedCost(ingredient, item);
    return {
      item,
      store,
      consumption:
        cost === null
          ? undefined
          : format(ui("consumedCost"), {
              quantity: amount(ingredient),
              price: money(cost),
            }),
    };
  };
  const costs = calculateCosts(data);
  const hasOffers = Boolean(
    data.shopping && Object.keys(data.shopping.offers).length,
  );
  const hasStepVideo = Boolean(data.video?.youtube || data.video?.native);
  const styles = (template = readTemplate("recipe")) =>
    templateStyles(template, {
      STORE_STYLES: Object.entries(data.shopping?.stores ?? {})
        .map(
          ([id, store]) =>
            `.store-${id}::before { background-image: url("${store.logo}"); }`,
        )
        .join("\n"),
      STEP_VIDEO_STYLES: hasStepVideo
        ? stepVideoStyles + (data.video?.native ? nativeClipStyles : "")
        : "",
    });
  return {
    data,
    locale,
    dir,
    local,
    rich,
    t,
    ui,
    money,
    date,
    amount,
    offer,
    costs,
    hasOffers,
    hasStepVideo,
    styles,
  };
}
export type RecipeView = ReturnType<typeof recipeView>;
