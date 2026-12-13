import {
  UI_KEYS,
  STEP_VIDEO_UI_KEYS,
  NATIVE_STEP_VIDEO_UI_KEYS,
  type Localized,
  type Quantity,
  type RecipeData,
  type VideoRange,
  type EmbeddedImage,
} from "./types.ts";

function fail(path: string, message: string): never {
  throw new Error(`${path}: ${message}`);
}
function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function object(
  value: unknown,
  path: string,
  keys?: readonly string[],
): Record<string, unknown> {
  if (!isObject(value)) fail(path, "expected an object");
  if (keys)
    for (const key of Object.keys(value)) {
      if (!keys.includes(key)) fail(`${path}.${key}`, "unknown field");
    }
  return value;
}
export function string(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim() || value.includes("{{"))
    fail(path, "expected nonempty text without template placeholders");
  return value;
}
function number(value: unknown, path: string, integer = false): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value <= 0 ||
    (integer && !Number.isSafeInteger(value))
  )
    fail(path, "expected a positive number");
  return value;
}
export function array<T>(
  value: unknown,
  path: string,
  read: (value: unknown, path: string) => T,
): T[] {
  if (!Array.isArray(value)) fail(path, "expected an array");
  return value.map((item, index) => read(item, `${path}[${index}]`));
}
function optional<T>(
  value: unknown,
  path: string,
  read: (value: unknown, path: string) => T,
): T | undefined {
  return value === undefined || value === null ? undefined : read(value, path);
}
export function choice<T extends string>(
  value: unknown,
  path: string,
  choices: readonly T[],
): T {
  const found = choices.find((item) => item === value);
  return found ?? fail(path, `expected ${choices.join(" or ")}`);
}
export function id(value: unknown, path: string): string {
  const result = string(value, path);
  if (
    !/^[a-z][a-z0-9-]*$/.test(result) ||
    ["constructor", "prototype"].includes(result)
  )
    fail(path, "expected a lowercase hyphen-separated identifier");
  return result;
}
export function url(value: unknown, path: string): string {
  const text = string(value, path);
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return fail(path, "expected an HTTP(S) URL");
  }
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  )
    fail(path, "expected a public HTTP(S) URL without credentials");
  return parsed.href;
}
function quantity(value: unknown, path: string): Quantity {
  const v = object(value, path, ["amount", "unit"]);
  return {
    amount: number(v.amount, `${path}.amount`),
    unit: choice(v.unit, `${path}.unit`, ["g", "ml", "unit"]),
  };
}
function range(value: unknown, path: string, extraKeys: string[] = []) {
  const v = object(value, path, ["min", "max", ...extraKeys]);
  const min = number(v.min, `${path}.min`);
  const max = number(v.max, `${path}.max`);
  if (max < min) fail(path, "maximum cannot be less than minimum");
  return { min, max };
}
function nullableText(value: unknown, path: string): string | null {
  return value === null ? null : string(value, path);
}
function observedOn(value: unknown, path: string): string {
  const text = string(value, path);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) fail(path, "expected YYYY-MM-DD");
  const date = new Date(`${text}T00:00:00Z`);
  if (
    !Number.isFinite(date.valueOf()) ||
    date.toISOString().slice(0, 10) !== text
  )
    fail(path, "invalid calendar date");
  return text;
}
function encoded(
  value: unknown,
  path: string,
  kind: "image" | "video" | "captions",
): string {
  const text = string(value, path);
  const pattern =
    kind === "image"
      ? /^data:image\/(?:jpeg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/
      : kind === "video"
        ? /^data:video\/(?:mp4|webm);base64,[A-Za-z0-9+/]+={0,2}$/
        : /^data:text\/vtt;base64,[A-Za-z0-9+/]+={0,2}$/;
  if (!pattern.test(text)) fail(path, `expected an embedded base64 ${kind}`);
  const payload = text.slice(text.indexOf(",") + 1);
  if (Buffer.from(payload, "base64").toString("base64") !== payload)
    fail(path, "invalid base64 encoding");
  return text;
}
function unique(values: string[], path: string) {
  if (new Set(values).size !== values.length)
    fail(path, "duplicate identifiers");
}

export function readLocalized(
  raw: unknown,
  path: string,
  locales: readonly string[],
): Localized {
  const text = object(raw, path, locales);
  return Object.fromEntries(
    locales.map((locale) => [
      locale,
      string(text[locale], `${path}.${locale}`),
    ]),
  );
}

export function readEmbeddedImage(
  raw: unknown,
  path: string,
  locales: readonly string[],
): EmbeddedImage {
  const item = object(raw, path, ["src", "width", "height", "alt", "credit"]);
  const localized = (value: unknown, path: string) =>
    readLocalized(value, path, locales);
  return {
    src: encoded(item.src, `${path}.src`, "image"),
    width: number(item.width, `${path}.width`, true),
    height: number(item.height, `${path}.height`, true),
    alt: localized(item.alt, `${path}.alt`),
    credit: optional(item.credit, `${path}.credit`, localized),
  };
}

export function parseVideoRange(
  raw: unknown,
  path: string,
  locales: readonly string[],
): VideoRange {
  const clip = object(raw, path, ["startSeconds", "endSeconds", "evidence"]);
  const start = clip.startSeconds;
  if (typeof start !== "number" || !Number.isSafeInteger(start) || start < 0)
    fail(`${path}.startSeconds`, "expected nonnegative integer seconds");
  const end = number(clip.endSeconds, `${path}.endSeconds`, true);
  if (end <= start) fail(path, "end must be greater than start");
  return {
    startSeconds: start,
    endSeconds: end,
    evidence: readLocalized(clip.evidence, `${path}.evidence`, locales),
  };
}

export function parseRecipe(value: unknown): RecipeData {
  const v = object(value, "recipe", [
    "schemaVersion",
    "id",
    "defaultLocale",
    "locales",
    "title",
    "description",
    "category",
    "byline",
    "introNotes",
    "notes",
    "source",
    "hero",
    "gallery",
    "video",
    "facts",
    "ingredientGroups",
    "steps",
    "timingNote",
    "shopping",
  ]);
  if (v.schemaVersion !== 1)
    fail("schemaVersion", "unsupported version; expected 1");
  const locales: RecipeData["locales"] = {};
  for (const [locale, raw] of Object.entries(object(v.locales, "locales"))) {
    if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(locale))
      fail("locales", `invalid language tag ${locale}`);
    const config = object(raw, `locales.${locale}`, ["dir", "ui"]);
    const labels = object(config.ui, `locales.${locale}.ui`, [
      ...UI_KEYS,
      ...STEP_VIDEO_UI_KEYS,
      ...NATIVE_STEP_VIDEO_UI_KEYS,
    ]);
    const ui: Record<string, string> = {};
    for (const key of UI_KEYS)
      ui[key] = string(labels[key], `locales.${locale}.ui.${key}`);
    for (const key of [...STEP_VIDEO_UI_KEYS, ...NATIVE_STEP_VIDEO_UI_KEYS])
      if (labels[key] !== undefined)
        ui[key] = string(labels[key], `locales.${locale}.ui.${key}`);
    locales[locale] = {
      dir: choice(config.dir, `locales.${locale}.dir`, ["rtl", "ltr"]),
      ui,
    };
  }
  const defaultLocale = string(v.defaultLocale, "defaultLocale");
  if (!Object.hasOwn(locales, defaultLocale))
    fail("defaultLocale", "must be declared in locales");
  function localized(raw: unknown, path: string): Localized {
    return readLocalized(raw, path, Object.keys(locales));
  }
  function captions(raw: unknown, path: string) {
    const track = object(raw, path, ["src", "language", "label"]);
    return {
      src: encoded(track.src, `${path}.src`, "captions"),
      language: string(track.language, `${path}.language`),
      label: localized(track.label, `${path}.label`),
    };
  }
  function image(raw: unknown, path: string) {
    return readEmbeddedImage(raw, path, Object.keys(locales));
  }
  const source = object(v.source, "source", [
    "url",
    "label",
    "note",
    "references",
    "author",
    "publisher",
    "archive",
  ]);
  const data: RecipeData = {
    schemaVersion: 1,
    id: id(v.id, "id"),
    defaultLocale,
    locales,
    title: localized(v.title, "title"),
    description: localized(v.description, "description"),
    category: optional(v.category, "category", localized),
    byline: optional(v.byline, "byline", localized),
    introNotes: optional(v.introNotes, "introNotes", (raw, path) =>
      array(raw, path, localized),
    ),
    notes: optional(v.notes, "notes", (raw, path) =>
      array(raw, path, (raw, path) => {
        const note = object(raw, path, ["id", "title", "paragraphs", "items"]);
        return {
          id: id(note.id, `${path}.id`),
          title: localized(note.title, `${path}.title`),
          paragraphs: array(note.paragraphs, `${path}.paragraphs`, localized),
          items: array(note.items, `${path}.items`, localized),
        };
      }),
    ),
    source: {
      url: url(source.url, "source.url"),
      label: optional(source.label, "source.label", localized),
      note: optional(source.note, "source.note", localized),
      references: optional(
        source.references,
        "source.references",
        (raw, path) =>
          array(raw, path, (raw, path) => {
            const reference = object(raw, path, ["url", "label"]);
            return {
              url: url(reference.url, `${path}.url`),
              label: localized(reference.label, `${path}.label`),
            };
          }),
      ),
      author: optional(source.author, "source.author", localized),
      publisher: optional(source.publisher, "source.publisher", localized),
      archive: optional(source.archive, "source.archive", (raw, path) => {
        const archive = object(raw, path, ["url", "label"]);
        return {
          url: url(archive.url, `${path}.url`),
          label: localized(archive.label, `${path}.label`),
        };
      }),
    },
    hero: optional(v.hero, "hero", image),
    gallery: array(v.gallery, "gallery", image),
    video: optional(v.video, "video", (raw, path) => {
      const video = object(raw, path, [
        "label",
        "credit",
        "src",
        "poster",
        "captions",
        "sourceUrl",
        "youtube",
        "native",
      ]);
      const src = optional(video.src, `${path}.src`, (value, path) =>
        encoded(value, path, "video"),
      );
      const poster = optional(video.poster, `${path}.poster`, (value, path) =>
        encoded(value, path, "image"),
      );
      const sourceUrl = optional(video.sourceUrl, `${path}.sourceUrl`, url);
      if ((!src && !sourceUrl) || (src && !poster))
        fail(path, "provide a source link or embedded video with a poster");
      return {
        label: localized(video.label, `${path}.label`),
        src,
        poster,
        sourceUrl,
        native: optional(video.native, `${path}.native`, (raw, path) => {
          const native = object(raw, path, ["durationSeconds"]);
          if (video.youtube)
            fail(path, "choose either YouTube or native step clips");
          if (!sourceUrl)
            fail(path, "native step clips require a public sourceUrl");
          return {
            durationSeconds: number(
              native.durationSeconds,
              `${path}.durationSeconds`,
            ),
          };
        }),
        youtube: optional(video.youtube, `${path}.youtube`, (raw, path) => {
          const youtube = object(raw, path, ["id", "durationSeconds"]);
          const videoId = string(youtube.id, `${path}.id`);
          if (!/^[A-Za-z0-9_-]{11}$/.test(videoId))
            fail(`${path}.id`, "expected an 11-character YouTube video ID");
          const source = sourceUrl ? new URL(sourceUrl) : undefined;
          const host = source?.hostname;
          const sourceId =
            host === "youtu.be"
              ? source?.pathname.slice(1)
              : ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(
                    host ?? "",
                  )
                ? source?.pathname === "/watch"
                  ? source.searchParams.get("v")
                  : source?.pathname.match(/^\/(?:shorts|embed)\/([^/]+)$/)?.[1]
                : undefined;
          if (sourceId !== videoId)
            fail(path, "YouTube ID must match video.sourceUrl");
          return {
            id: videoId,
            durationSeconds: number(
              youtube.durationSeconds,
              `${path}.durationSeconds`,
              true,
            ),
          };
        }),
        credit: optional(video.credit, `${path}.credit`, localized),
        captions: optional(video.captions, `${path}.captions`, (raw, path) => {
          if (!src) fail(path, "captions require an embedded video");
          return captions(raw, path);
        }),
      };
    }),
    facts: array(v.facts, "facts", (raw, path) => {
      const fact = object(raw, path, ["label", "value"]);
      return {
        label: localized(fact.label, `${path}.label`),
        value: localized(fact.value, `${path}.value`),
      };
    }),
    ingredientGroups: array(
      v.ingredientGroups,
      "ingredientGroups",
      (raw, path) => {
        const group = object(raw, path, ["id", "title", "items"]);
        const items = array(group.items, `${path}.items`, (raw, path) => {
          const item = object(raw, path, [
            "id",
            "text",
            "quantity",
            "offerIds",
          ]);
          return {
            id: id(item.id, `${path}.id`),
            text: localized(item.text, `${path}.text`),
            quantity: optional(item.quantity, `${path}.quantity`, quantity),
            offerIds: array(item.offerIds, `${path}.offerIds`, id),
          };
        });
        if (!items.length) fail(path, "ingredient groups cannot be empty");
        return {
          id: id(group.id, `${path}.id`),
          title: optional(group.title, `${path}.title`, localized),
          items,
        };
      },
    ),
    steps: array(v.steps, "steps", (raw, path) => {
      const step = object(raw, path, [
        "id",
        "section",
        "text",
        "timing",
        "videoRange",
        "videoClip",
      ]);
      const timing = object(step.timing, `${path}.timing`, [
        "min",
        "max",
        "label",
        "estimated",
        "note",
        "sourceMinutes",
      ]);
      if (typeof timing.estimated !== "boolean")
        fail(`${path}.timing.estimated`, "expected a boolean");
      const numeric = timing.min !== undefined || timing.max !== undefined;
      if (!numeric && !timing.label)
        fail(
          `${path}.timing`,
          "provide a numeric range or an exact localized minutes label",
        );
      return {
        id: id(step.id, `${path}.id`),
        section: optional(step.section, `${path}.section`, localized),
        text: localized(step.text, `${path}.text`),
        videoRange: optional(
          step.videoRange,
          `${path}.videoRange`,
          (raw, path) => parseVideoRange(raw, path, Object.keys(locales)),
        ),
        videoClip: optional(
          step.videoClip,
          `${path}.videoClip`,
          (raw, path) => {
            const clip = object(raw, path, [
              "src",
              "poster",
              "durationSeconds",
              "captions",
              "note",
            ]);
            return {
              src: encoded(clip.src, `${path}.src`, "video"),
              poster: encoded(clip.poster, `${path}.poster`, "image"),
              durationSeconds: number(
                clip.durationSeconds,
                `${path}.durationSeconds`,
              ),
              captions: optional(clip.captions, `${path}.captions`, captions),
              note: optional(clip.note, `${path}.note`, localized),
            };
          },
        ),
        timing: {
          ...(numeric
            ? range(timing, `${path}.timing`, [
                "estimated",
                "note",
                "sourceMinutes",
                "label",
              ])
            : {}),
          label: optional(timing.label, `${path}.timing.label`, localized),
          estimated: timing.estimated,
          note: optional(timing.note, `${path}.timing.note`, localized),
          sourceMinutes: optional(
            timing.sourceMinutes,
            `${path}.timing.sourceMinutes`,
            (raw, path) => array(raw, path, range),
          ),
        },
      };
    }),
    timingNote: optional(v.timingNote, "timingNote", localized),
  };
  if (!data.ingredientGroups.length || !data.steps.length)
    fail("recipe", "ingredients and steps are required");
  for (const [index, step] of data.steps.entries()) {
    const duration =
      data.video?.youtube?.durationSeconds ??
      data.video?.native?.durationSeconds;
    if (duration !== undefined) {
      if (!step.videoRange)
        fail(
          `steps[${index}].videoRange`,
          "required for every video-backed step",
        );
      if (step.videoRange.endSeconds > duration)
        fail(
          `steps[${index}].videoRange`,
          "range exceeds the source video duration",
        );
    } else if (step.videoRange) {
      fail(
        `steps[${index}].videoRange`,
        "requires video.youtube or video.native metadata",
      );
    }
    if (data.video?.native) {
      if (!step.videoClip)
        fail(`steps[${index}].videoClip`, "required for every native step");
      if (
        step.videoRange &&
        Math.abs(
          step.videoClip.durationSeconds -
            (step.videoRange.endSeconds - step.videoRange.startSeconds),
        ) > 0.1
      )
        fail(
          `steps[${index}].videoClip.durationSeconds`,
          "must match the source range within 0.1 seconds",
        );
    } else if (step.videoClip) {
      fail(`steps[${index}].videoClip`, "requires video.native metadata");
    }
  }
  if (data.video?.youtube || data.video?.native) {
    const required = data.video.native
      ? NATIVE_STEP_VIDEO_UI_KEYS
      : STEP_VIDEO_UI_KEYS;
    for (const [locale, config] of Object.entries(locales))
      for (const key of required)
        string(config.ui[key], `locales.${locale}.ui.${key}`);
  }
  const ingredients = data.ingredientGroups.flatMap((group) => group.items);
  unique(
    ingredients.map((item) => item.id),
    "ingredients",
  );
  unique(
    data.ingredientGroups.map((group) => group.id),
    "ingredientGroups",
  );
  unique(
    data.steps.map((step) => step.id),
    "steps",
  );
  unique(data.notes?.map((note) => note.id) ?? [], "notes");
  if (v.shopping !== undefined && v.shopping !== null) {
    const shopping = object(v.shopping, "shopping", [
      "hint",
      "stores",
      "offers",
      "cost",
    ]);
    const stores: NonNullable<RecipeData["shopping"]>["stores"] = {};
    for (const [key, raw] of Object.entries(
      object(shopping.stores, "shopping.stores"),
    )) {
      id(key, "shopping.stores");
      const store = object(raw, `shopping.stores.${key}`, [
        "name",
        "origin",
        "logo",
        "conditions",
      ]);
      const origin = url(store.origin, `shopping.stores.${key}.origin`);
      if (
        new URL(origin).protocol !== "https:" ||
        new URL(origin).pathname !== "/"
      )
        fail(`shopping.stores.${key}.origin`, "expected an HTTPS origin");
      stores[key] = {
        name: localized(store.name, `shopping.stores.${key}.name`),
        origin: new URL(origin).origin,
        logo: encoded(store.logo, `shopping.stores.${key}.logo`, "image"),
        conditions: localized(
          store.conditions,
          `shopping.stores.${key}.conditions`,
        ),
      };
    }
    const offers: NonNullable<RecipeData["shopping"]>["offers"] = {};
    for (const [key, raw] of Object.entries(
      object(shopping.offers, "shopping.offers"),
    )) {
      id(key, "shopping.offers");
      const path = `shopping.offers.${key}`;
      const offer = object(raw, path, [
        "store",
        "name",
        "url",
        "priceAgorot",
        "currency",
        "priceBasis",
        "priceKind",
        "package",
        "quantity",
        "detail",
        "observedOn",
        "sourceUpdatedAt",
        "storeId",
        "badgeLabel",
      ]);
      const storeId = id(offer.store, `${path}.store`);
      const store = stores[storeId];
      if (!store) fail(`${path}.store`, "unknown store");
      const productUrl = url(offer.url, `${path}.url`);
      if (new URL(productUrl).origin !== store.origin)
        fail(`${path}.url`, "product URL must use the store origin");
      const price = offer.priceAgorot;
      if (
        price !== null &&
        (typeof price !== "number" || !Number.isSafeInteger(price) || price < 0)
      )
        fail(
          `${path}.priceAgorot`,
          "expected nonnegative integer agorot or null",
        );
      offers[key] = {
        store: storeId,
        name: localized(offer.name, `${path}.name`),
        url: productUrl,
        priceAgorot: price,
        currency: choice(offer.currency, `${path}.currency`, ["ILS"]),
        priceBasis: choice(offer.priceBasis, `${path}.priceBasis`, [
          "package",
          "unknown",
        ]),
        priceKind: choice(offer.priceKind, `${path}.priceKind`, [
          "regular",
          "conditional",
          "unknown",
        ]),
        package: localized(offer.package, `${path}.package`),
        quantity: optional(offer.quantity, `${path}.quantity`, quantity),
        detail: localized(offer.detail, `${path}.detail`),
        observedOn: observedOn(offer.observedOn, `${path}.observedOn`),
        sourceUpdatedAt: nullableText(
          offer.sourceUpdatedAt,
          `${path}.sourceUpdatedAt`,
        ),
        storeId: nullableText(offer.storeId, `${path}.storeId`),
        badgeLabel: optional(offer.badgeLabel, `${path}.badgeLabel`, localized),
      };
    }
    data.shopping = {
      hint: localized(shopping.hint, "shopping.hint"),
      stores,
      offers,
      cost: optional(shopping.cost, "shopping.cost", (raw, path) => {
        const cost = object(raw, path, ["kind", "basis", "variants", "notes"]);
        return {
          kind: choice(cost.kind, `${path}.kind`, ["partial"]),
          basis: choice(cost.basis, `${path}.basis`, ["consumption"]),
          variants: array(cost.variants, `${path}.variants`, (raw, path) => {
            const variant = object(raw, path, ["id", "label", "lines"]);
            return {
              id: id(variant.id, `${path}.id`),
              label: localized(variant.label, `${path}.label`),
              lines: array(variant.lines, `${path}.lines`, (raw, path) => {
                const line = object(raw, path, ["ingredientId", "offerId"]);
                return {
                  ingredientId: id(line.ingredientId, `${path}.ingredientId`),
                  offerId: id(line.offerId, `${path}.offerId`),
                };
              }),
            };
          }),
          notes: array(cost.notes, `${path}.notes`, localized),
        };
      }),
    };
  }
  for (const ingredient of ingredients) {
    unique(ingredient.offerIds, `ingredient ${ingredient.id}`);
    for (const offerId of ingredient.offerIds) {
      if (!data.shopping?.offers[offerId])
        fail(`ingredient ${ingredient.id}`, `unknown offer ${offerId}`);
    }
  }
  return data;
}

export function recipeDataScript(
  html: string,
  scriptId: "recipe-data" | "index-data" = "recipe-data",
) {
  const matches = [
    ...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi),
  ].flatMap((match) => {
    const attributes = match[1] ?? "";
    if (
      attributes
        .match(/(?:^|\s)id\s*=\s*(["'])(.*?)\1(?:\s|$)/i)?.[2]
        ?.toLowerCase() !== scriptId ||
      !/(?:^|\s)type\s*=\s*(["'])application\/json\1(?:\s|$)/i.test(attributes)
    )
      return [];
    return [{ whole: match[0], json: match[2] ?? "" }];
  });
  const result = matches[0];
  if (matches.length !== 1 || !result)
    fail(scriptId, "expected exactly one application/json script");
  return result;
}

export function extractRecipe(html: string): RecipeData {
  const script = recipeDataScript(html);
  let value: unknown;
  try {
    value = JSON.parse(script.json);
  } catch {
    return fail("recipe-data", "invalid JSON");
  }
  return parseRecipe(value);
}

export function text(value: Localized, locale: string): string {
  const result = value[locale];
  if (typeof result !== "string") fail("translation", `missing ${locale}`);
  return result;
}
