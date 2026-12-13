import type { IndexData } from "./index.ts";

export function filterIndex(
  recipes: IndexData["recipes"],
  locale: string,
  query: string,
): string[] {
  function normalize(value: string) {
    return value
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/['"‘’׳״]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return recipes
    .filter((recipe) => {
      const fields = [
        recipe.title,
        recipe.description,
        recipe.details,
        recipe.keywords,
      ].map((value) => {
        const localized = value[locale];
        if (localized === undefined)
          throw new Error(`Missing index translation: ${locale}`);
        return localized;
      });
      const content = normalize([recipe.id, ...fields].join(" "));
      return terms.every((term) => content.includes(term));
    })
    .map((recipe) => recipe.id);
}

export function initializeIndexTheme(
  root: Pick<HTMLElement, "dataset">,
  button: Pick<HTMLButtonElement, "setAttribute" | "addEventListener">,
  preference: Pick<MediaQueryList, "matches" | "addEventListener">,
) {
  let manual = false;
  function apply(dark: boolean) {
    root.dataset.theme = dark ? "dark" : "light";
    button.setAttribute("aria-pressed", String(dark));
  }
  apply(preference.matches);
  button.addEventListener("click", () => {
    manual = true;
    apply(root.dataset.theme !== "dark");
  });
  preference.addEventListener("change", () => {
    if (!manual) apply(preference.matches);
  });
}

export function indexInteractions(
  data: IndexData,
  filter: typeof filterIndex,
  initializeTheme: typeof initializeIndexTheme,
) {
  const locale = document.documentElement.lang;
  const config = Object.hasOwn(data.locales, locale)
    ? data.locales[locale]
    : undefined;
  if (!config) throw new Error(`Unknown rendered locale: ${locale}`);
  const input = document.getElementById("recipe-search");
  const clear = document.getElementById("clear-search");
  const count = document.getElementById("results-count");
  const empty = document.getElementById("no-results");
  const navigation = document.getElementById("navigation-disclosure");
  const themeToggle = document.getElementById("theme-toggle");
  if (
    !(input instanceof HTMLInputElement) ||
    !(clear instanceof HTMLButtonElement) ||
    !count ||
    !empty ||
    !(navigation instanceof HTMLDetailsElement) ||
    !(themeToggle instanceof HTMLButtonElement)
  )
    throw new Error("Missing generated index controls");
  initializeTheme(
    document.documentElement,
    themeToggle,
    matchMedia("(prefers-color-scheme: dark)"),
  );
  const search = input;
  const clearButton = clear;
  const resultsCount = count;
  const emptyState = empty;
  const disclosure = navigation;
  const countLabel = config.ui.resultsCount;
  if (!countLabel) throw new Error("Missing index results-count label");
  const label = countLabel;
  const rows = Array.from(
    document.querySelectorAll<HTMLElement>("[data-recipe]"),
  );
  function update() {
    const matches = new Set(filter(data.recipes, locale, search.value));
    for (const row of rows) row.hidden = !matches.has(row.dataset.recipe ?? "");
    resultsCount.textContent = label
      .replaceAll("{count}", String(matches.size))
      .replaceAll("{total}", String(data.recipes.length));
    emptyState.hidden = matches.size !== 0;
    clearButton.disabled = search.value.length === 0;
  }
  function reset() {
    search.value = "";
    update();
    search.focus();
  }
  search.addEventListener("input", update);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.isComposing && search.value) {
      event.preventDefault();
      reset();
    }
  });
  clearButton.addEventListener("click", reset);
  const desktop = matchMedia("(min-width: 900px)");
  function setNavigation() {
    disclosure.open = desktop.matches;
  }
  desktop.addEventListener("change", setNavigation);
  setNavigation();
  update();
  document
    .querySelectorAll<HTMLElement>("[data-interactive]")
    .forEach((element) => {
      element.hidden = false;
    });
}
