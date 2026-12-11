import { createHttpClient, type HttpClient } from "../http.ts";
import {
  isRecord,
  StoreError,
  toAgorot,
  validateSearch,
  type ProductOffer,
  type SearchOptions,
  type StoreAdapter,
  type StoreSearchResult,
} from "../types.ts";

const ORIGIN = "https://www.shufersal.co.il";

export interface ShufersalAdapterOptions {
  http?: HttpClient;
  now?: () => Date;
  storeId?: string;
}

function invalidResponse(): never {
  throw new StoreError(
    "invalid_response",
    "Shufersal returned an unexpected catalog response.",
  );
}

function packageSize(value: unknown): ProductOffer["packageSize"] {
  if (typeof value !== "string") return null;
  const match =
    /^(\d+(?:\.\d+)?)\s*(גרם|ג['׳״"]?|ק["״׳']?ג|קילוגרם|מ["״׳']?ל|מיליליטר|ליטר|יחידות|יחידה)$/u.exec(
      value.trim(),
    );
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2] ?? "";
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (unit === "ליטר") return { amount: amount * 1000, unit: "ml" };
  if (/^(?:ק|קילוגרם)/u.test(unit)) return { amount: amount * 1000, unit: "g" };
  if (/^(?:מ)/u.test(unit)) return { amount, unit: "ml" };
  return { amount, unit: unit.startsWith("יחיד") ? "unit" : "g" };
}

function productUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value, `${ORIGIN}/online/he/`);
    if (
      value.startsWith("/") &&
      !value.startsWith("//") &&
      !url.pathname.startsWith("/online/")
    ) {
      url.pathname = `/online/he${url.pathname}`;
    }
    return url.origin === ORIGIN && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export class ShufersalAdapter implements StoreAdapter {
  readonly id = "shufersal" as const;
  private readonly http: HttpClient;
  private readonly now: () => Date;

  constructor(options: ShufersalAdapterOptions = {}) {
    if (options.storeId !== undefined) {
      throw new StoreError(
        "configuration_required",
        "Shufersal public search cannot select a branch; omit storeId.",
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
    const url = new URL("/online/he/search/results", ORIGIN);
    url.searchParams.set("q", `${search.query}:relevance`);
    url.searchParams.set("limit", String(search.limit));
    url.searchParams.set("page", "0");
    const response = await this.http.requestJson(url, {
      method: "GET",
      signal: options.signal,
    });
    if (
      !isRecord(response) ||
      !Array.isArray(response.results) ||
      !isRecord(response.pagination)
    )
      invalidResponse();
    const total = response.pagination.totalNumberOfResults;
    if (
      typeof total !== "number" ||
      !Number.isSafeInteger(total) ||
      total < response.results.length
    )
      invalidResponse();
    const observedAt = this.now().toISOString();
    const products = response.results
      .map((item): ProductOffer => {
        if (
          !isRecord(item) ||
          typeof item.code !== "string" ||
          !item.code.trim() ||
          typeof item.name !== "string" ||
          !item.name.trim()
        )
          invalidResponse();
        if (item.price != null && !isRecord(item.price)) invalidResponse();
        const price = isRecord(item.price) ? item.price : null;
        if (price?.currencyIso != null && price.currencyIso !== "ILS")
          invalidResponse();
        const priceAgorot = toAgorot(price?.value);
        const weighted =
          isRecord(item.sellingMethod) &&
          item.sellingMethod.code === "BY_WEIGHT";
        const stock =
          isRecord(item.stock) && isRecord(item.stock.stockLevelStatus)
            ? item.stock.stockLevelStatus.code
            : null;
        return {
          store: this.id,
          id: item.code,
          name: item.name,
          barcode: null,
          url: productUrl(item.url),
          priceAgorot,
          currency: "ILS",
          priceBasis:
            !weighted &&
            isRecord(item.sellingMethod) &&
            item.sellingMethod.code === "BY_UNIT"
              ? "package"
              : "unknown",
          priceKind: priceAgorot === null ? "unknown" : "regular",
          priceNote: weighted
            ? "Weighted product; listed price is not a fixed-package price. Promotions are not applied."
            : "Listed regular price; promotions are not applied.",
          packageSize: weighted ? null : packageSize(item.unitDescription),
          availability:
            stock === "inStock"
              ? "in_stock"
              : stock === "outOfStock"
                ? "out_of_stock"
                : "unknown",
          observedAt,
          sourceUpdatedAt: null,
          source: "online",
          storeId: null,
        };
      })
      .slice(0, search.limit);
    return {
      store: this.id,
      query: search.query,
      products,
      warnings: [
        "Public online catalog only; no branch, delivery eligibility, or checkout price is confirmed.",
        ...(total > products.length
          ? ["Only the first page of matching products is included."]
          : []),
      ],
    };
  }
}
