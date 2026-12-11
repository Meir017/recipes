import type { Localized, RecipeData } from "./types.ts";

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
  function local(value: Localized) {
    const result = value[locale];
    if (result === undefined) throw new Error(`Missing translation: ${locale}`);
    return result;
  }
  function element(id: string) {
    const value = document.getElementById(id);
    if (!value) throw new Error(`Missing generated element: ${id}`);
    return value;
  }
  function format(pattern: string, values: Record<string, string>) {
    return pattern.replace(/\{(\w+)\}/g, (_, key: string) => {
      const value = values[key];
      if (value === undefined)
        throw new Error(`Missing label argument: ${key}`);
      return value;
    });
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
  const shopping = data.shopping;
  if (!shopping || !Object.keys(shopping.offers).length) return;
  const popover = element("store-popover");
  const linkElement = element("offer-link");
  const closeButton = element("close-offer");
  const extraDetails = element("offer-extra");
  const detailsToggle = element("toggle-offer-details");
  const pricesInput = element("show-prices");
  if (!(linkElement instanceof HTMLAnchorElement))
    throw new Error("Invalid generated product link");
  if (!(pricesInput instanceof HTMLInputElement))
    throw new Error("Invalid generated price switch");
  const pricesToggle: HTMLInputElement = pricesInput;
  const offerLink: HTMLAnchorElement = linkElement;
  let active: HTMLAnchorElement | null = null;
  let pinned = false;
  let timer: ReturnType<typeof setTimeout>;
  let restoringFocus = false;
  function close(restore = false) {
    clearTimeout(timer);
    const button = active;
    button?.setAttribute("aria-expanded", "false");
    active = null;
    pinned = false;
    popover.hidden = true;
    if (restore && button) {
      restoringFocus = true;
      button.focus({ preventScroll: true });
      restoringFocus = false;
    }
  }
  function position() {
    if (popover.hidden || !active) return;
    const anchor = active.getBoundingClientRect();
    if (anchor.bottom < 0 || anchor.top > innerHeight) {
      close();
      return;
    }
    const width = popover.offsetWidth;
    const height = popover.offsetHeight;
    const below = anchor.bottom + 8;
    const preferred =
      below + height <= innerHeight - 12 ? below : anchor.top - height - 8;
    popover.style.left = `${Math.max(12, Math.min(anchor.right - width, innerWidth - width - 12))}px`;
    popover.style.top = `${Math.max(12, Math.min(preferred, innerHeight - height - 12))}px`;
  }
  function open(button: HTMLAnchorElement, pin = false) {
    if (!pricesToggle.checked) return;
    clearTimeout(timer);
    const changed = active !== button;
    if (changed) {
      extraDetails.hidden = true;
      detailsToggle.setAttribute("aria-expanded", "false");
      popover.scrollTop = 0;
    }
    active?.setAttribute("aria-expanded", "false");
    active = button;
    pinned = pin || (!changed && pinned);
    const offer = shopping?.offers[button.dataset.offer ?? ""];
    const store = offer && shopping?.stores[offer.store];
    if (!offer || !store) throw new Error("Invalid generated offer reference");
    element("offer-store").textContent = local(store.name);
    element("offer-title").textContent = local(offer.name);
    element("offer-price").textContent =
      offer.priceAgorot === null
        ? ui("unknownPrice")
        : new Intl.NumberFormat(locale, {
            style: "currency",
            currency: offer.currency,
          }).format(offer.priceAgorot / 100);
    element("offer-package").textContent = local(offer.package);
    element("offer-detail").textContent = local(offer.detail);
    element("offer-conditions").textContent = local(store.conditions);
    element("offer-consumption").textContent =
      button.dataset.consumption ?? ui("notCosted");
    const date = new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeZone: "UTC",
    }).format(new Date(`${offer.observedOn}T00:00:00Z`));
    element("offer-observed").textContent = format(ui("observedOn"), { date });
    element("offer-updated").textContent = offer.sourceUpdatedAt
      ? format(ui("sourceUpdated"), { date: offer.sourceUpdatedAt })
      : ui("sourceDateUnknown");
    element("offer-branch").textContent = offer.storeId
      ? format(ui("branch"), { branch: offer.storeId })
      : ui("branchUnknown");
    offerLink.href = offer.url;
    popover.hidden = false;
    button.setAttribute("aria-expanded", "true");
    position();
  }
  function scheduleClose() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (
        !pinned &&
        !popover.matches(":hover") &&
        !active?.matches(":hover") &&
        !popover.contains(document.activeElement) &&
        document.activeElement !== active
      )
        close();
    }, 180);
  }
  document
    .querySelectorAll<HTMLAnchorElement>(".store-button")
    .forEach((button) => {
      button.addEventListener("pointerenter", (event) => {
        if (event.pointerType !== "touch") open(button);
      });
      button.addEventListener("pointerleave", scheduleClose);
      button.addEventListener("focus", () => {
        if (!restoringFocus) open(button);
      });
      button.addEventListener("blur", scheduleClose);
      button.addEventListener("click", (event) => {
        if (
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        )
          return;
        event.preventDefault();
        if (active === button && pinned) close();
        else {
          open(button, true);
          closeButton.focus({ preventScroll: true });
        }
      });
    });
  popover.addEventListener("pointerenter", () => clearTimeout(timer));
  popover.addEventListener("pointerleave", scheduleClose);
  pricesToggle.addEventListener("change", () => {
    if (!pricesToggle.checked) close();
  });
  detailsToggle.addEventListener("click", () => {
    const expanded = extraDetails.hidden;
    extraDetails.hidden = !expanded;
    detailsToggle.setAttribute("aria-expanded", String(expanded));
    position();
  });
  closeButton.addEventListener("click", () => close(true));
  document.addEventListener("pointerdown", (event) => {
    if (
      event.target instanceof Node &&
      !popover.hidden &&
      !popover.contains(event.target) &&
      !active?.contains(event.target)
    )
      close();
  });
  document.addEventListener("focusin", (event) => {
    if (
      event.target instanceof Node &&
      !popover.hidden &&
      !popover.contains(event.target) &&
      !active?.contains(event.target)
    ) {
      pinned = false;
      scheduleClose();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !popover.hidden) {
      event.preventDefault();
      close(popover.contains(document.activeElement));
    }
  });
  addEventListener("resize", position);
  addEventListener("scroll", position, true);
}
