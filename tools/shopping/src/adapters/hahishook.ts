import { createHttpClient, type HttpClient } from "../http.ts";
import {
  isRecord,
  StoreError,
  validateSearch,
  type ProductOffer,
  type SearchOptions,
  type StoreAdapter,
  type StoreSearchResult,
} from "../types.ts";

const ORIGIN = "https://hahishook.com";

interface HahishookOptions {
  http?: HttpClient;
  now?: () => Date;
  storeId?: string;
}

function invalidResponse(): never {
  throw new StoreError(
    "invalid_response",
    "Hahishook returned an unsupported product response.",
  );
}

function priceInAgorot(prices: Record<string, unknown>): number | null {
  if (
    prices.currency_code !== "ILS" ||
    typeof prices.currency_minor_unit !== "number" ||
    !Number.isInteger(prices.currency_minor_unit) ||
    prices.currency_minor_unit < 0 ||
    prices.currency_minor_unit > 20
  ) {
    invalidResponse();
  }
  const price = prices.price;
  if (price === undefined || price === null || price === "") return null;
  if (typeof price !== "string" || !/^\d+$/.test(price) || price.length > 40) {
    invalidResponse();
  }
  // Store API amounts are integer minor units, not decimal shekels.
  const numerator = BigInt(price) * 100n;
  const denominator = 10n ** BigInt(prices.currency_minor_unit);
  if (numerator % denominator !== 0n) invalidResponse();
  const agorot = numerator / denominator;
  if (agorot > BigInt(Number.MAX_SAFE_INTEGER)) invalidResponse();
  return Number(agorot);
}

function productUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") invalidResponse();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalidResponse();
  }
  if (url.origin !== ORIGIN || url.username || url.password) invalidResponse();
  return url.href;
}

export class HahishookAdapter implements StoreAdapter {
  readonly id = "hahishook" as const;
  private readonly http: HttpClient;
  private readonly now: () => Date;

  constructor(options: HahishookOptions = {}) {
    if (options.storeId !== undefined) {
      throw new StoreError(
        "configuration_required",
        "Hahishook public search cannot select a delivery location; omit storeId.",
      );
    }
    this.http = options.http ?? createHttpClient({ allowedOrigins: [ORIGIN] });
    this.now = options.now ?? (() => new Date());
  }

  async search(
    query: string,
    options: SearchOptions = {},
  ): Promise<StoreSearchResult> {
    const search = validateSearch(query, options);
    const url = new URL("/wp-json/wc/store/v1/products", ORIGIN);
    url.searchParams.set("search", search.query);
    url.searchParams.set("per_page", String(search.limit));
    const response = await this.http.requestJson(url, {
      method: "GET",
      credentials: "omit",
      signal: options.signal,
    });
    if (!Array.isArray(response)) invalidResponse();
    const warnings: string[] = [];
    const observedAt = this.now().toISOString();
    const products = response.map((value: unknown): ProductOffer => {
      if (
        !isRecord(value) ||
        typeof value.id !== "number" ||
        !Number.isSafeInteger(value.id) ||
        value.id <= 0 ||
        typeof value.name !== "string" ||
        !value.name.trim() ||
        !isRecord(value.prices) ||
        (value.is_in_stock !== undefined &&
          value.is_in_stock !== null &&
          typeof value.is_in_stock !== "boolean")
      ) {
        return invalidResponse();
      }
      let priceAgorot = priceInAgorot(value.prices);
      if (
        value.prices.price_range !== undefined &&
        value.prices.price_range !== null
      ) {
        if (!isRecord(value.prices.price_range)) invalidResponse();
        priceAgorot = null;
        warnings.push(
          `Product ${value.id} has a price range, not a single package price.`,
        );
      } else if (priceAgorot === null) {
        warnings.push(`Product ${value.id} has no published price.`);
      }
      return {
        store: this.id,
        id: String(value.id),
        name: value.name,
        barcode: null,
        url: productUrl(value.permalink),
        priceAgorot,
        currency: "ILS",
        priceBasis: priceAgorot === null ? "unknown" : "package",
        priceKind: "unknown",
        priceNote:
          "Public catalog only; checkout and promotion conditions are unverified.",
        packageSize: null,
        availability:
          value.is_in_stock === true
            ? "in_stock"
            : value.is_in_stock === false
              ? "out_of_stock"
              : "unknown",
        observedAt,
        sourceUpdatedAt: null,
        source: "online",
        storeId: null,
      };
    });
    return {
      store: this.id,
      query: search.query,
      products: products.slice(0, search.limit),
      warnings,
    };
  }
}
