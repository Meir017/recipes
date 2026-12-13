import { calculateCosts, consumedCost } from "./cost.ts";
import { parseRecipe, recipeDataScript, text } from "./data.ts";
import { recipeInteractions } from "./interactions.ts";
import {
  stepVideoStyles,
  nativeClipStyles,
  videoTimestamp,
  youtubeClipUrls,
} from "./step-video.ts";
import type { EmbeddedImage, Ingredient, Localized } from "./types.ts";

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

export function renderRecipe(
  value: unknown,
  template: string,
  requestedLocale?: string,
): string {
  template = template.replace(/\r\n/g, "\n");
  const data = parseRecipe(value);
  const locale = requestedLocale ?? data.defaultLocale;
  const config = Object.hasOwn(data.locales, locale)
    ? data.locales[locale]
    : undefined;
  if (!config) throw new Error(`Unsupported locale: ${locale}`);
  const e = escapeHtml;
  const local = (value: Localized) => text(value, locale);
  function ui(key: string) {
    const value = config?.ui[key];
    if (value === undefined) throw new Error(`Missing UI label: ${key}`);
    return value;
  }
  function format(pattern: string, values: Record<string, string | number>) {
    return pattern.replace(/\{(\w+)\}/g, (_, key: string) => {
      const value = values[key];
      if (value === undefined)
        throw new Error(`Missing label argument: ${key}`);
      return String(value);
    });
  }
  const rich = (raw: string) => richText(raw, config.dir);
  const t = (value: Localized) => rich(local(value));
  const money = (agorot: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "ILS",
    }).format(agorot / 100);
  const moneyHtml = (agorot: number) =>
    `<bdi dir="auto">${e(money(agorot))}</bdi>`;
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
  const youtube = data.video?.youtube;
  const native = data.video?.native;
  const hasStepVideo = Boolean(youtube || native);
  function image(item: EmbeddedImage, hero = false) {
    return `<figure${hero ? ' class="hero-photo"' : ""}><img src="${e(item.src)}" width="${item.width}" height="${item.height}" alt="${e(local(item.alt))}" ${hero ? 'fetchpriority="high"' : 'loading="lazy"'}>${item.credit ? `<figcaption>${t(item.credit)}</figcaption>` : ""}</figure>`;
  }
  function amount(ingredient: Ingredient) {
    const q = ingredient.quantity;
    if (!q) throw new Error("Cannot display an unknown recipe quantity");
    return `${new Intl.NumberFormat(locale).format(q.amount)} ${ui(q.unit === "g" ? "unitG" : q.unit === "ml" ? "unitMl" : "unitUnit")}`;
  }
  function badges(ingredient: Ingredient) {
    if (!ingredient.offerIds.length) return "";
    return `<span class="ingredient-offers shopping-only">${ingredient.offerIds
      .map((id) => {
        const offer = data.shopping?.offers[id];
        const store = offer && data.shopping?.stores[offer.store];
        if (!offer || !store) throw new Error(`Unknown offer: ${id}`);
        const cost = consumedCost(ingredient, offer);
        const consumption =
          cost === null
            ? ""
            : ` data-consumption="${e(format(ui("consumedCost"), { quantity: amount(ingredient), price: money(cost) }))}"`;
        return `<a class="store-button store-${offer.store}" data-offer="${id}"${consumption} href="${e(offer.url)}" target="_blank" rel="noopener noreferrer" aria-label="${e(format(ui("offerLabel"), { store: local(store.name), product: local(offer.name) }))}" aria-haspopup="dialog" aria-controls="store-popover" aria-expanded="false"><span class="store-label">${t(store.name)}${offer.badgeLabel ? `<span class="store-variant">${t(offer.badgeLabel)}</span>` : ""}</span></a>`;
      })
      .join("")}</span>`;
  }
  const costs = calculateCosts(data);
  let costHtml = "";
  if (data.shopping?.cost && costs.length) {
    const details = new Map(
      costs
        .flatMap((variant) => variant.lines)
        .map((line) => [`${line.ingredientId}:${line.offerId}`, line]),
    );
    const dates = [
      ...new Set(
        costs.flatMap((variant) =>
          variant.lines.map((line) => line.offer.observedOn),
        ),
      ),
    ]
      .map(date)
      .join(", ");
    costHtml = `<section class="recipe-cost shopping-only" aria-labelledby="cost-title">
      <h2 id="cost-title">${e(ui("partialCost"))}</h2>
      <p>${rich(format(ui("partialIntro"), { count: costs[0]?.lines.length ?? 0, date: dates }))}</p>
      <dl class="cost-totals">${costs.map((variant) => `<div><dt>${t(variant.label)}</dt><dd id="cost-total-${variant.id}" data-agorot="${variant.total}">${moneyHtml(variant.total)}</dd></div>`).join("")}</dl>
      <details><summary>${e(ui("costDetails"))}</summary><dl class="cost-breakdown">${[...details.values()].map((line) => `<div><dt>${t(line.offer.name)} · ${e(amount(line.ingredient))}</dt><dd data-agorot="${line.amount}">${moneyHtml(line.amount)}</dd></div>`).join("")}</dl>
      <p>${e(ui("roundingNote"))}</p>${data.shopping.cost.notes.map((note) => `<p>${t(note)}</p>`).join("")}</details>
    </section>`;
  }
  const hasOffers =
    data.shopping && Object.keys(data.shopping.offers).length > 0;
  const popover = hasOffers
    ? `<div class="store-popover shopping-only" id="store-popover" role="dialog" aria-labelledby="offer-title" hidden>
    <button class="popover-close" id="close-offer" type="button" aria-label="${e(ui("closeOffer"))}">×</button>
    <p class="offer-store" id="offer-store"></p><h2 id="offer-title"></h2>
    <div class="offer-summary"><p class="offer-price"><bdi dir="auto" id="offer-price"></bdi></p><p class="offer-package" id="offer-package"></p></div>
    <p class="offer-note offer-conditions" id="offer-conditions"></p><p class="offer-note" id="offer-observed"></p>
    <div class="offer-actions">
      <a class="button primary" id="offer-link" target="_blank" rel="noopener noreferrer" aria-label="${e(ui("viewProduct"))}">${e(ui("viewProductShort"))}<span aria-hidden="true">↗</span></a>
      <button class="button offer-toggle" id="toggle-offer-details" type="button" aria-expanded="false" aria-controls="offer-extra">${e(ui("offerMoreDetails"))}</button>
    </div>
    <div class="offer-extra" id="offer-extra" hidden>
      <p id="offer-detail"></p><p id="offer-consumption"></p>
      <p class="offer-note" id="offer-updated"></p><p class="offer-note" id="offer-branch"></p>
      <p class="offer-note">${e(ui("catalogWarning"))}</p>
    </div>
  </div>`
    : "";
  let video = "";
  if (data.video) {
    const item = data.video;
    video = `<section class="media-section" aria-labelledby="video-title"><h2 id="video-title">${e(ui("video"))}</h2>${
      item.src
        ? `<video controls preload="none" playsinline style="max-block-size: 80vh; object-fit: contain" poster="${e(item.poster ?? "")}" aria-label="${e(local(item.label))}"><source src="${e(item.src)}" type="${item.src.startsWith("data:video/mp4") ? "video/mp4" : "video/webm"}">${item.captions ? `<track kind="captions" src="${e(item.captions.src)}" srclang="${e(item.captions.language)}" label="${e(local(item.captions.label))}" default>` : ""}</video>`
        : `<a href="${e(item.sourceUrl ?? "")}">${e(ui("sourceVideo"))}</a>`
    }${item.credit ? `<p class="byline">${t(item.credit)}</p>` : ""}</section>`;
  }
  const body = `<main><article aria-labelledby="recipe-title">
    <header><div class="hero${data.hero ? "" : " hero-text-only"}"><div>
      ${data.category ? `<p class="eyebrow">${t(data.category)}</p>` : ""}
      <h1 id="recipe-title">${t(data.title)}</h1><p class="description">${t(data.description)}</p>
      ${
        data.byline
          ? `<p class="byline">${t(data.byline)}</p>`
          : data.source.author || data.source.publisher
            ? `<p class="byline">${[data.source.author, data.source.publisher]
                .filter((value): value is Localized => value !== undefined)
                .map(t)
                .join(" · ")}</p>`
            : ""
      }
      <div class="actions"><a class="button primary" href="#recipe">${e(ui("jump"))}</a><button class="button" type="button" data-interactive hidden onclick="window.print()">${e(ui("print"))}</button>${hasOffers ? `<label class="button prices-toggle"><input type="checkbox" role="switch" id="show-prices"><span class="price-switch" aria-hidden="true"></span>${e(ui("showPrices"))}</label>` : ""}</div>
    </div>${data.hero ? image(data.hero, true) : ""}</div>
    ${data.facts.length ? `<dl class="details">${data.facts.map((fact) => `<div><dt>${t(fact.label)}</dt><dd>${t(fact.value)}</dd></div>`).join("")}</dl>` : ""}</header>
    ${data.introNotes?.length ? `<aside class="source-note">${data.introNotes.map((note) => `<p>${t(note)}</p>`).join("")}</aside>` : ""}
    ${costHtml}
    <div class="recipe${hasStepVideo ? " recipe-with-video" : ""}" id="recipe"><section class="ingredients" aria-labelledby="ingredients-title">
      <h2 id="ingredients-title">${e(ui("ingredients"))}</h2>
      <div class="ingredient-copy" data-interactive hidden><button class="button" id="copy-ingredients" type="button">${e(ui("copy"))}</button>
        <p class="copy-status" id="copy-status" role="status" aria-live="polite"></p>
        <div class="copy-fallback" id="copy-fallback" hidden><label for="ingredients-text">${e(ui("manualCopy"))}</label><textarea id="ingredients-text" rows="8" dir="auto" readonly></textarea></div>
      </div>
      ${data.ingredientGroups.map((group) => `${group.title ? `<h3>${t(group.title)}</h3>` : ""}<ul role="list">${group.items.map((item) => `<li data-ingredient="${item.id}"><span class="ingredient-text">${t(item.text)}</span>${badges(item)}</li>`).join("")}</ul>`).join("")}
      ${data.shopping ? `<p class="shopping-note shopping-only">${t(data.shopping.hint)}</p>` : ""}
    </section><section aria-labelledby="method-title"><h2 id="method-title">${e(ui("method"))}</h2>
      ${data.timingNote ? `<p class="timing-note">${t(data.timingNote)}</p>` : ""}
      <ol>${data.steps
        .map((step, index) => {
          const time = step.timing;
          if (!time.label && (time.min === undefined || time.max === undefined))
            throw new Error(`Missing timing for ${step.id}`);
          const minutes =
            time.min === time.max
              ? String(time.min)
              : `${time.min}–${time.max}`;
          let clip = "";
          if (youtube && step.videoRange) {
            const range = step.videoRange;
            const urls = youtubeClipUrls(youtube.id, range);
            const interval = `${videoTimestamp(range.startSeconds)}–${videoTimestamp(range.endSeconds)}`;
            const label = format(ui("stepVideo"), {
              step: index + 1,
              range: `\u2066${interval}\u2069`,
            });
            clip = `<figure class="step-clip"><iframe src="${e(urls.embed)}" title="${e(label)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe><figcaption><bdi dir="ltr">${e(interval)}</bdi><a href="${e(urls.source)}" target="_blank" rel="noopener noreferrer">${e(ui("stepVideoFallback"))}</a></figcaption></figure>`;
          } else if (native && step.videoRange && step.videoClip) {
            const media = step.videoClip;
            const interval = `${videoTimestamp(step.videoRange.startSeconds)}–${videoTimestamp(step.videoRange.endSeconds)}`;
            const label = format(ui("nativeStepVideo"), {
              step: index + 1,
              range: `\u2066${interval}\u2069`,
            });
            clip = `<figure class="step-clip"><video controls preload="none" playsinline poster="${e(media.poster)}" aria-label="${e(label)}"><source src="${e(media.src)}" type="${media.src.startsWith("data:video/mp4") ? "video/mp4" : "video/webm"}">${media.captions ? `<track kind="captions" src="${e(media.captions.src)}" srclang="${e(media.captions.language)}" label="${e(local(media.captions.label))}" default>` : ""}</video><figcaption><bdi dir="ltr">${e(interval)}</bdi><a href="${e(data.video?.sourceUrl ?? "")}" target="_blank" rel="noopener noreferrer">${e(ui("nativeStepVideoFallback"))}</a>${media.note ? `<p class="step-clip-note">${t(media.note)}</p>` : ""}</figcaption></figure>`;
          }
          return `<li${hasStepVideo ? ` class="step-with-video" id="method-step-${step.id}"` : ""} data-step="${step.id}">${hasStepVideo ? '<div class="step-content">' : ""}${step.section ? `<h3 class="step-section">${t(step.section)}</h3>` : ""}<span class="step-time">${time.label ? t(time.label) : `${time.estimated ? `${e(ui("estimatedTime"))} ` : ""}${rich(minutes)} ${e(ui("minutes"))}`}${time.note ? ` · ${t(time.note)}` : ""}</span><p class="step-description">${t(step.text)}</p>${hasStepVideo ? "</div>" : ""}${clip}</li>`;
        })
        .join("")}</ol>
    </section></div>
    ${data.notes?.map((note) => `<section class="recipe-notes" aria-labelledby="note-${note.id}"><h2 id="note-${note.id}">${t(note.title)}</h2>${note.paragraphs.map((paragraph) => `<p>${t(paragraph)}</p>`).join("")}${note.items.length ? `<ul>${note.items.map((item) => `<li>${t(item)}</li>`).join("")}</ul>` : ""}</section>`).join("") ?? ""}
    ${data.gallery.length ? `<section class="media-section" aria-labelledby="gallery-title"><h2 id="gallery-title">${e(ui("gallery"))}</h2><div class="gallery">${data.gallery.map((item) => image(item)).join("")}</div></section>` : ""}
    ${video}
    <footer>${e(ui("source"))} <a href="${e(data.source.url)}">${data.source.label ? t(data.source.label) : `${t(data.title)}${data.source.author ? ` — ${t(data.source.author)}` : ""}${data.source.publisher ? `, ${t(data.source.publisher)}` : ""}`}</a>${data.source.archive ? ` · <a href="${e(data.source.archive.url)}">${t(data.source.archive.label)}</a>` : ""}.${data.source.note ? ` ${t(data.source.note)}` : ""}${data.source.references?.map((reference) => ` <a href="${e(reference.url)}">${t(reference.label)}</a>`).join("") ?? ""}${hasOffers ? ` <span class="shopping-only">${e(ui("logoCredit"))}</span>` : ""}</footer>
  </article></main>${popover}`;
  const script = recipeDataScript(template);
  let output = template.replace(
    script.whole,
    () =>
      `<script type="application/json" id="recipe-data">\n${serializeRecipe(data)}\n</script>`,
  );
  const styles = Object.entries(data.shopping?.stores ?? {})
    .map(
      ([id, store]) =>
        `.store-${id}::before { background-image: url("${store.logo}"); }`,
    )
    .join("\n");
  const replacements = {
    LANG: e(locale),
    DIR: config.dir,
    TITLE: e(local(data.title)),
    DESCRIPTION: e(local(data.description)),
    CONTENT: body,
    STORE_STYLES: styles,
    STEP_VIDEO_STYLES: hasStepVideo
      ? stepVideoStyles + (native ? nativeClipStyles : "")
      : "",
    INTERACTIONS: `(${recipeInteractions.toString()})(JSON.parse(document.getElementById("recipe-data").textContent));`,
  };
  for (const [key, replacement] of Object.entries(replacements)) {
    const token = `{{${key}}}`;
    if (output.split(token).length !== 2)
      throw new Error(`Template must contain ${token} exactly once`);
    output = output.replace(token, () => replacement);
  }
  if (output.includes("{{"))
    throw new Error("Generated page contains unfilled placeholders");
  return output.replace(/^[ \t]+$/gm, "");
}
