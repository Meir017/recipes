export type Localized = Record<string, string>;
export interface Quantity {
  amount: number;
  unit: "g" | "ml" | "unit";
}
export interface Ingredient {
  id: string;
  text: Localized;
  quantity?: Quantity;
  offerIds: string[];
}
export interface EmbeddedImage {
  src: string;
  width: number;
  height: number;
  alt: Localized;
  credit?: Localized;
}
export interface VideoRange {
  startSeconds: number;
  endSeconds: number;
  evidence: Localized;
}
export interface VideoCaptions {
  src: string;
  language: string;
  label: Localized;
}
export interface VideoClip {
  src: string;
  poster: string;
  durationSeconds: number;
  captions?: VideoCaptions;
  note?: Localized;
}
export interface Offer {
  store: string;
  name: Localized;
  url: string;
  priceAgorot: number | null;
  currency: "ILS";
  priceBasis: "package" | "unknown";
  priceKind: "regular" | "conditional" | "unknown";
  package: Localized;
  quantity?: Quantity;
  detail: Localized;
  observedOn: string;
  sourceUpdatedAt: string | null;
  storeId: string | null;
  badgeLabel?: Localized;
}
export interface RecipeData {
  schemaVersion: 1;
  id: string;
  defaultLocale: string;
  locales: Record<string, { dir: "rtl" | "ltr"; ui: Record<string, string> }>;
  title: Localized;
  description: Localized;
  category?: Localized;
  byline?: Localized;
  introNotes?: Localized[];
  notes?: {
    id: string;
    title: Localized;
    paragraphs: Localized[];
    items: Localized[];
  }[];
  source: {
    url: string;
    label?: Localized;
    note?: Localized;
    references?: { url: string; label: Localized }[];
    author?: Localized;
    publisher?: Localized;
    archive?: { url: string; label: Localized };
  };
  hero?: EmbeddedImage;
  gallery: EmbeddedImage[];
  video?: {
    label: Localized;
    credit?: Localized;
    src?: string;
    poster?: string;
    captions?: VideoCaptions;
    sourceUrl?: string;
    youtube?: { id: string; durationSeconds: number };
    native?: { durationSeconds: number };
  };
  facts: { label: Localized; value: Localized }[];
  ingredientGroups: { id: string; title?: Localized; items: Ingredient[] }[];
  steps: {
    id: string;
    section?: Localized;
    text: Localized;
    videoRange?: VideoRange;
    videoClip?: VideoClip;
    timing: {
      min?: number;
      max?: number;
      label?: Localized;
      estimated: boolean;
      note?: Localized;
      sourceMinutes?: { min: number; max: number }[];
    };
  }[];
  timingNote?: Localized;
  shopping?: {
    hint: Localized;
    stores: Record<
      string,
      { name: Localized; origin: string; logo: string; conditions: Localized }
    >;
    offers: Record<string, Offer>;
    cost?: {
      kind: "partial";
      basis: "consumption";
      variants: {
        id: string;
        label: Localized;
        lines: { ingredientId: string; offerId: string }[];
      }[];
      notes: Localized[];
    };
  };
}

export const STEP_VIDEO_UI_KEYS = ["stepVideo", "stepVideoFallback"] as const;
export const NATIVE_STEP_VIDEO_UI_KEYS = [
  "nativeStepVideo",
  "nativeStepVideoFallback",
] as const;

export const UI_KEYS = [
  "darkMode",
  "backToCatalog",
  "jump",
  "print",
  "showPrices",
  "ingredients",
  "method",
  "copy",
  "copied",
  "copyFailed",
  "manualCopy",
  "minutes",
  "estimatedTime",
  "source",
  "gallery",
  "video",
  "sourceVideo",
  "closeOffer",
  "viewProduct",
  "viewProductShort",
  "offerMoreDetails",
  "offerLabel",
  "unknownPrice",
  "observedOn",
  "sourceDateUnknown",
  "sourceUpdated",
  "branchUnknown",
  "branch",
  "catalogWarning",
  "notCosted",
  "consumedCost",
  "partialCost",
  "partialIntro",
  "costDetails",
  "roundingNote",
  "logoCredit",
  "unitG",
  "unitMl",
  "unitUnit",
] as const;
