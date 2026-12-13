import { experimental_AstroContainer } from "astro/container";
import RecipePage from "../site/components/RecipePage.astro";
import IndexPage from "../site/components/IndexPage.astro";
import { recipeView } from "../src/view.ts";
import { parseIndex } from "../src/index.ts";

const container = await experimental_AstroContainer.create();

export function renderRecipe(
  value: unknown,
  template: string,
  locale?: string,
) {
  const view = recipeView(value, locale);
  return container.renderToString(RecipePage, {
    props: { data: view.data, template, locale: view.locale },
  });
}

export function renderIndex(value: unknown, template: string, locale?: string) {
  const data = parseIndex(value);
  locale ??= data.defaultLocale;
  if (!Object.hasOwn(data.locales, locale))
    throw new Error(`Unsupported locale: ${locale}`);
  return container.renderToString(IndexPage, {
    props: { data, template, locale },
  });
}
