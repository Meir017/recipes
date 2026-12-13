export function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}
export function serializeRecipe(value: unknown) {
  return JSON.stringify(value, null, 2).replace(
    /[<>&\u2028\u2029]/g,
    (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}
export function richText(raw: string, dir: "rtl" | "ltr") {
  if (dir !== "rtl") return escapeHtml(raw);
  return raw
    .split(
      /((?<![\d/-])(?:\d+ )?\d+\/\d+(?![\d/])|(?<![\d.-])\d+(?:\.\d+)?\s*[–x×-]\s*\d+(?:\.\d+)?(?![\d.-]))/g,
    )
    .map((part, index) =>
      index % 2 ? `<bdi dir="ltr">${escapeHtml(part)}</bdi>` : escapeHtml(part),
    )
    .join("");
}
