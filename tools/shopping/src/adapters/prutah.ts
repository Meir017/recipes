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

export interface PrutahOptions {
  http?: HttpClient;
  now?: () => Date;
  storeId?: string;
}

interface Retailer {
  id: "tiv-taam" | "keshet-teamim";
  origin: string;
  retailerId: string;
}

const filters = JSON.stringify({
  must: {
    exists: ["family.id", "family.categoriesPaths.id", "branch.regularPrice"],
    term: { "branch.isActive": true, "branch.isVisible": true },
  },
  mustNot: { term: { "branch.regularPrice": 0 } },
});

function invalidResponse(): never {
  throw new StoreError(
    "invalid_response",
    "The Prutah catalog response does not match the verified product schema.",
  );
}

function identifier(value: unknown): string | null {
  if (typeof value === "string" && /^[1-9]\d*$/.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  return null;
}

function checkCurrency(record: Record<string, unknown>): void {
  if (record.currency !== undefined && record.currency !== "ILS") {
    invalidResponse();
  }
  if (record.currencyCode !== undefined && record.currencyCode !== "ILS") {
    invalidResponse();
  }
}

function packageSize(
  product: Record<string, unknown>,
): ProductOffer["packageSize"] {
  if (
    product.isWeighable !== false ||
    product.numberOfItems !== 1 ||
    typeof product.weight !== "number" ||
    !Number.isFinite(product.weight) ||
    product.weight <= 0 ||
    !isRecord(product.unitOfMeasure) ||
    !isRecord(product.unitOfMeasure.names)
  ) {
    return null;
  }
  const label = product.unitOfMeasure.names["2"];
  if (typeof label !== "string") return null;
  const unit = label.toLowerCase();
  const multiplier = unit === "gram" ? 1 : 1000;
  if (unit !== "gram" && unit !== "kilogram" && unit !== "liter") {
    return null;
  }
  const amount = product.weight * multiplier;
  if (!Number.isFinite(amount) || amount > Number.MAX_SAFE_INTEGER) return null;
  return { amount, unit: unit === "liter" ? "ml" : "g" };
}

export class PrutahAdapter implements StoreAdapter {
  readonly id: Retailer["id"];
  private readonly http: HttpClient;
  private readonly now: () => Date;
  private readonly storeId: string | undefined;

  constructor(
    private readonly retailer: Retailer,
    options: PrutahOptions = {},
  ) {
    this.id = retailer.id;
    this.http =
      options.http ?? createHttpClient({ allowedOrigins: [retailer.origin] });
    this.now = options.now ?? (() => new Date());
    this.storeId = options.storeId;
  }

  async search(
    query: string,
    options: SearchOptions = {},
  ): Promise<StoreSearchResult> {
    const search = validateSearch(query, options);
    if (
      typeof this.storeId !== "string" ||
      !/^[1-9]\d{0,14}$/.test(this.storeId)
    ) {
      throw new StoreError(
        "configuration_required",
        `Configure ${this.id} storeId with the intended numeric Prutah branch ID; no branch is selected automatically.`,
      );
    }
    const url = new URL(
      `/v2/retailers/${this.retailer.retailerId}/branches/${this.storeId}/products`,
      this.retailer.origin,
    );
    url.search = new URLSearchParams({
      appId: "4",
      query: search.query,
      size: String(search.limit),
      from: "0",
      isSearch: "true",
      languageId: "1",
      filters,
    }).toString();
    const response = await this.http.requestJson(url, {
      method: "GET",
      signal: options.signal,
      credentials: "omit",
    });
    if (
      !isRecord(response) ||
      !Array.isArray(response.products) ||
      typeof response.total !== "number" ||
      !Number.isSafeInteger(response.total) ||
      response.total < response.products.length
    ) {
      invalidResponse();
    }
    checkCurrency(response);
    const observedAt = this.now().toISOString();
    const products = response.products.map((product: unknown): ProductOffer => {
      if (
        !isRecord(product) ||
        typeof product.localName !== "string" ||
        !product.localName.trim() ||
        !isRecord(product.branch)
      ) {
        invalidResponse();
      }
      const id = identifier(product.id);
      if (!id) invalidResponse();
      const branch = product.branch;
      if (
        (branch.id !== undefined && identifier(branch.id) !== this.storeId) ||
        (product.retailerId !== undefined &&
          identifier(product.retailerId) !== this.retailer.retailerId)
      ) {
        invalidResponse();
      }
      checkCurrency(product);
      checkCurrency(branch);
      const weighed = product.isWeighable === true;
      const price = weighed ? null : toAgorot(branch.regularPrice);
      return {
        store: this.id,
        id,
        name: product.localName,
        barcode: null,
        url: null,
        priceAgorot: price,
        currency: "ILS",
        priceBasis: product.isWeighable === false ? "package" : "unknown",
        priceKind: price === null ? "unknown" : "regular",
        priceNote: weighed
          ? "Sold by weight; a full-package price is not available."
          : price === null
            ? "A valid regular price was not supplied."
            : "Regular branch price; conditional promotions are not applied.",
        packageSize: packageSize(product),
        availability: branch.isOutOfStock === true ? "out_of_stock" : "unknown",
        observedAt,
        sourceUpdatedAt: null,
        source: "online",
        storeId: this.storeId ?? null,
      };
    });
    const warnings = [
      "Branch-specific online prices; stock and delivery eligibility are not confirmed.",
      "Conditional promotions are not applied; barcodes and product URLs are unverified.",
    ];
    if (products.some((product) => product.priceAgorot === null)) {
      warnings.push(
        "Some products have no verified full-package regular price.",
      );
    }
    if (response.total > search.limit) {
      warnings.push(
        "Search results are limited; additional products may exist.",
      );
    }
    return {
      store: this.id,
      query: search.query,
      products: products.slice(0, search.limit),
      warnings,
    };
  }
}
