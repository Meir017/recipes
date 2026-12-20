import type { IndexData } from "./index.ts";

function normalize(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['"‘’׳״]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function filterSearch(
  entries: { id: string; content: string }[],
  query: string,
): string[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return entries
    .filter((entry) => {
      const content = normalize(entry.content);
      return terms.every((term) => content.includes(term));
    })
    .map((entry) => entry.id);
}

export function filterIndex(
  recipes: IndexData["recipes"],
  locale: string,
  query: string,
): string[] {
  return filterSearch(
    recipes.map((recipe) => {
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
      return { id: recipe.id, content: [recipe.id, ...fields].join(" ") };
    }),
    query,
  );
}

export function indexInteractions() {
  const input = document.getElementById("recipe-search");
  const clear = document.getElementById("clear-search");
  const count = document.getElementById("results-count");
  const empty = document.getElementById("no-results");
  const navigation = document.getElementById("navigation-disclosure");
  if (
    !(input instanceof HTMLInputElement) ||
    !(clear instanceof HTMLButtonElement) ||
    !(count instanceof HTMLElement) ||
    !empty ||
    !(navigation instanceof HTMLDetailsElement)
  )
    throw new Error("Missing generated index controls");
  const countLabel = count.dataset.resultsLabel;
  if (!countLabel) throw new Error("Missing index results-count label");
  const panel = input.closest<HTMLElement>(".search-panel");
  if (!panel) throw new Error("Missing generated index search panel");
  const rows = Array.from(
    document.querySelectorAll<HTMLElement>("[data-recipe]"),
  );
  const entries = Array.from(
    document.querySelectorAll<HTMLElement>("#recipe-list > [data-recipe]"),
    (row) => {
      const id = row.dataset.recipe;
      const keywords = row.dataset.searchKeywords;
      const fields = Array.from(
        row.querySelectorAll(".recipe-summary h3, .recipe-summary p"),
        (field) => field.textContent,
      );
      if (!id || keywords === undefined || fields.length !== 3)
        throw new Error("Missing generated index search text");
      return { id, content: [id, ...fields, keywords].join(" ") };
    },
  );
  const update = () => {
    const matches = new Set(filterSearch(entries, input.value));
    for (const row of rows) row.hidden = !matches.has(row.dataset.recipe ?? "");
    count.textContent = countLabel
      .replaceAll("{count}", String(matches.size))
      .replaceAll("{total}", String(entries.length));
    empty.hidden = matches.size !== 0;
    clear.disabled = input.value.length === 0;
  };
  const reset = () => {
    input.value = "";
    update();
    input.focus();
  };
  input.addEventListener("input", update);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.isComposing && input.value) {
      event.preventDefault();
      reset();
    }
  });
  clear.addEventListener("click", reset);
  const desktop = matchMedia("(min-width: 900px)");
  const setNavigation = () => {
    navigation.open = desktop.matches;
  };
  desktop.addEventListener("change", setNavigation);
  setNavigation();
  update();
  panel.hidden = false;
}
