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

const ORIGIN = "https://www.rami-levy.co.il";

export interface RamiLevyAdapterOptions {
  http?: HttpClient;
  now?: () => Date;
  storeId?: string;
}

function invalidResponse(): never {
  throw new StoreError(
    "invalid_response",
    "Rami Levy returned an unexpected catalog response.",
  );
}

function identifier(value: unknown): string | null {
  if (typeof value === "string" && /^\d+$/u.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
    return String(value);
  return null;
}

export class RamiLevyAdapter implements StoreAdapter {
  readonly id = "rami-levy" as const;
  private readonly http: HttpClient;
  private readonly now: () => Date;
  private readonly storeId: string;

  constructor(options: RamiLevyAdapterOptions = {}) {
    if (
      !options.storeId ||
      !/^[1-9]\d*$/u.test(options.storeId) ||
      !Number.isSafeInteger(Number(options.storeId))
    ) {
      throw new StoreError(
        "configuration_required",
        "Rami Levy search requires an explicit positive numeric storeId.",
      );
    }
    this.storeId = options.storeId;
    this.http = options.http ?? createHttpClient({ allowedOrigins: [ORIGIN] });
    this.now = options.now ?? (() => new Date());
  }

  async search(
    query: string,
    options: SearchOptions = {},
  ): Promise<StoreSearchResult> {
    const search = validateSearch(query, options);
    const response = await this.http.requestJson(
      new URL("/api/catalog", ORIGIN),
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Locale: "he" },
        body: JSON.stringify({
          q: search.query,
          store: this.storeId,
          aggs: 0,
          size: search.limit,
          from: 0,
        }),
        signal: options.signal,
      },
    );
    if (!isRecord(response)) invalidResponse();
    if (
      response.status === 401 ||
      response.status === 403 ||
      response.status === 429
    ) {
      throw new StoreError(
        response.status === 401
          ? "auth_required"
          : response.status === 403
            ? "access_blocked"
            : "rate_limited",
        "Rami Levy rejected the catalog request.",
      );
    }
    if (
      response.status !== 200 ||
      !Array.isArray(response.data) ||
      typeof response.total !== "number" ||
      !Number.isSafeInteger(response.total) ||
      response.total < response.data.length
    )
      invalidResponse();
    const observedAt = this.now().toISOString();
    const products = response.data
      .map((item): ProductOffer => {
        if (!isRecord(item)) invalidResponse();
        const id = identifier(item.id);
        if (id === null || typeof item.name !== "string" || !item.name.trim())
          invalidResponse();
        if (item.price != null && !isRecord(item.price)) invalidResponse();
        if (item.prop != null && !isRecord(item.prop)) invalidResponse();
        const weighted =
          isRecord(item.prop) &&
          (item.prop.by_kilo === 1 || item.prop.sw_shakil === 1);
        if (
          item.available_in != null &&
          (!Array.isArray(item.available_in) ||
            !item.available_in.every(
              (value) =>
                typeof value === "number" &&
                Number.isSafeInteger(value) &&
                value > 0,
            ))
        )
          invalidResponse();
        const available = Array.isArray(item.available_in)
          ? item.available_in.includes(Number(this.storeId))
          : null;
        const priceAgorot = toAgorot(
          isRecord(item.price) ? item.price.price : null,
        );
        return {
          store: this.id,
          id,
          name: item.name,
          barcode: identifier(item.barcode),
          url: null,
          priceAgorot,
          currency: "ILS",
          priceBasis:
            !weighted &&
            isRecord(item.prop) &&
            item.prop.by_kilo === 0 &&
            item.prop.sw_shakil === 0
              ? "package"
              : "unknown",
          priceKind: priceAgorot === null ? "unknown" : "regular",
          priceNote: weighted
            ? "Weighted product; listed price is not a fixed-package price. Promotions are not applied."
            : "Listed regular catalog price; promotions are not applied.",
          packageSize: null,
          availability: available === false ? "out_of_stock" : "unknown",
          observedAt,
          sourceUpdatedAt: null,
          source: "online",
          storeId: this.storeId,
        };
      })
      .slice(0, search.limit);
    return {
      store: this.id,
      query: search.query,
      products,
      warnings: [
        "Branch catalog inclusion is not confirmation of current stock, delivery eligibility, or checkout price.",
        ...(response.total > products.length
          ? ["Only the first page of matching products is included."]
          : []),
      ],
    };
  }
}
