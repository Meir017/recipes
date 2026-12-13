import type { RecipeData } from "./types.ts";

export function recipeInteractions(data: RecipeData) {
  const locale = document.documentElement.lang;
  const config = Object.hasOwn(data.locales, locale)
    ? data.locales[locale]
    : undefined;
  if (!config) throw new Error(`Unknown rendered locale: ${locale}`);
  const labels = config.ui;
  document
    .querySelectorAll<HTMLElement>("[data-interactive]")
    .forEach((element) => {
      element.hidden = false;
    });
  function ui(key: string) {
    const value = labels[key];
    if (value === undefined) throw new Error(`Missing UI label: ${key}`);
    return value;
  }
  function element(id: string) {
    const value = document.getElementById(id);
    if (!value) throw new Error(`Missing generated element: ${id}`);
    return value;
  }
  const copyButton = element("copy-ingredients");
  const copyStatus = element("copy-status");
  const copyFallback = element("copy-fallback");
  const textarea = element("ingredients-text");
  if (
    !(copyButton instanceof HTMLButtonElement) ||
    !(textarea instanceof HTMLTextAreaElement)
  )
    throw new Error("Invalid generated ingredient controls");
  const ingredientsText: HTMLTextAreaElement = textarea;
  copyButton.addEventListener("click", async () => {
    const text = Array.from(
      document.querySelectorAll(".ingredients h3, .ingredient-text"),
    )
      .map((item) =>
        item.tagName === "H3"
          ? `\n${item.textContent?.trim()}`
          : `- ${item.textContent?.trim()}`,
      )
      .join("\n")
      .trim();
    copyStatus.textContent = "";
    copyFallback.hidden = true;
    function manualCopy() {
      ingredientsText.value = text;
      copyFallback.hidden = false;
      copyStatus.textContent = ui("copyFailed");
      ingredientsText.focus();
      ingredientsText.select();
    }
    if (!navigator.clipboard?.writeText) {
      manualCopy();
      return;
    }
    copyButton.disabled = true;
    try {
      await navigator.clipboard.writeText(text);
      copyStatus.textContent = ui("copied");
    } catch {
      manualCopy();
    } finally {
      copyButton.disabled = false;
    }
  });
}
