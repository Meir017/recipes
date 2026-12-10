export const STORE_IDS = [
  "shufersal",
  "rami-levy",
  "hahishook",
  "tiv-taam",
  "keshet-teamim",
  "osher-ad",
] as const;

export type StoreId = (typeof STORE_IDS)[number];
export type PackageUnit = "g" | "ml" | "unit";

export interface ProductOffer {
  store: StoreId;
  id: string;
  name: string;
  barcode: string | null;
  url: string | null;
  priceAgorot: number | null;
  currency: "ILS";
  priceBasis: "package" | "unknown";
  priceKind: "regular" | "conditional" | "unknown";
  priceNote: string | null;
  packageSize: { amount: number; unit: PackageUnit } | null;
  availability: "in_stock" | "out_of_stock" | "unknown";
  observedAt: string;
  sourceUpdatedAt: string | null;
  source: "online" | "price-transparency";
  storeId: string | null;
}

export interface SearchOptions {
  limit?: number;
  signal?: AbortSignal;
}

export interface StoreSearchResult {
  store: StoreId;
  query: string;
  products: ProductOffer[];
  warnings: string[];
}

export interface StoreAdapter {
  readonly id: StoreId;
  search(query: string, options?: SearchOptions): Promise<StoreSearchResult>;
}

export type StoreErrorCode =
  | "invalid_query"
  | "configuration_required"
  | "auth_required"
  | "access_blocked"
  | "rate_limited"
  | "http_error"
  | "invalid_response"
  | "network_error"
  | "timeout"
  | "cancelled";

export class StoreError extends Error {
  constructor(
    public readonly code: StoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "StoreError";
  }
}

export function validateSearch(
  query: string,
  options: SearchOptions = {},
): { query: string; limit: number } {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length > 200) {
    throw new StoreError(
      "invalid_query",
      "Provide a search query between 1 and 200 characters.",
    );
  }
  const limit = options.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new StoreError(
      "invalid_query",
      "Search limit must be an integer between 1 and 100.",
    );
  }
  if (options.signal?.aborted) {
    throw new StoreError("cancelled", "Search was cancelled.");
  }
  return { query: trimmed, limit };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function toAgorot(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole = "", fraction = ""] = text.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) ? amount : null;
}
