export function initializeTheme(
  root: Pick<HTMLElement, "dataset">,
  button: Pick<
    HTMLButtonElement,
    "setAttribute" | "addEventListener" | "hidden"
  >,
  preference: Pick<MediaQueryList, "matches" | "addEventListener">,
) {
  let manual = false;
  function apply(dark: boolean) {
    root.dataset.theme = dark ? "dark" : "light";
    button.setAttribute("aria-pressed", String(dark));
  }
  apply(preference.matches);
  button.hidden = false;
  button.addEventListener("click", () => {
    manual = true;
    apply(root.dataset.theme !== "dark");
  });
  preference.addEventListener("change", () => {
    if (!manual) apply(preference.matches);
  });
}
