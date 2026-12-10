import { describe, expect, test } from "bun:test";
import { createHttpClient, type HttpClient } from "../http.ts";
import { StoreError } from "../types.ts";
import { KeshetTeamimAdapter } from "./keshet-teamim.ts";
import { TivTaamAdapter } from "./tiv-taam.ts";

const now = () => new Date("2026-12-10T18:45:00.000Z");

function product(overrides: Record<string, unknown> = {}) {
  return {
    id: 1530306,
    localName: "חלב דל שומן בקרטון",
    retailerId: 1062,
    weight: 1,
    unitOfMeasure: { id: 6, names: { "2": "Liter" } },
    isWeighable: false,
    numberOfItems: 1,
    branch: { id: 924, regularPrice: 6.92, isOutOfStock: false },
    ...overrides,
  };
}

function httpFor(value: unknown): HttpClient {
  return { requestJson: async () => value };
}

describe("Prutah public catalog", () => {
  for (const store of [
    {
      Adapter: TivTaamAdapter,
      id: "tiv-taam",
      origin: "https://www.tivtaam.co.il",
      retailerId: "1062",
      branchId: "924",
    },
    {
      Adapter: KeshetTeamimAdapter,
      id: "keshet-teamim",
      origin: "https://www.keshet-teamim.co.il",
      retailerId: "1219",
      branchId: "2585",
    },
  ]) {
    test(`${store.id} encodes a read-only public search and keeps branch context`, async () => {
      const signal = new AbortController().signal;
      const http: HttpClient = {
        async requestJson(url, init) {
          expect(url.origin).toBe(store.origin);
          expect(url.pathname).toBe(
            `/v2/retailers/${store.retailerId}/branches/${store.branchId}/products`,
          );
          expect(url.searchParams.get("query")).toBe("חלב & שיבולת+שועל");
          expect(url.searchParams.get("size")).toBe("1");
          expect(url.searchParams.get("from")).toBe("0");
          expect(url.searchParams.get("appId")).toBe("4");
          expect(url.searchParams.get("languageId")).toBe("1");
          expect(url.searchParams.get("isSearch")).toBe("true");
          expect(JSON.parse(url.searchParams.get("filters") ?? "")).toEqual({
            must: {
              exists: [
                "family.id",
                "family.categoriesPaths.id",
                "branch.regularPrice",
              ],
              term: { "branch.isActive": true, "branch.isVisible": true },
            },
            mustNot: { term: { "branch.regularPrice": 0 } },
          });
          expect(init?.method).toBe("GET");
          expect(init?.body).toBeUndefined();
          expect(new Headers(init?.headers).get("Authorization")).toBeNull();
          expect(init?.credentials).toBe("omit");
          expect(init?.signal).toBe(signal);
          const item = product({
            retailerId: Number(store.retailerId),
            branch: {
              id: Number(store.branchId),
              regularPrice: "6.92",
              isOutOfStock: false,
              salePrice: 1,
            },
          });
          return { total: 3, products: [item, { ...item, id: "1530307" }] };
        },
      };
      const result = await new store.Adapter({
        http,
        now,
        storeId: store.branchId,
      }).search("  חלב & שיבולת+שועל  ", { limit: 1, signal });
      expect(result.products).toHaveLength(1);
      expect(result.products[0]).toMatchObject({
        store: store.id,
        id: "1530306",
        priceAgorot: 692,
        priceKind: "regular",
        currency: "ILS",
        storeId: store.branchId,
        source: "online",
        packageSize: { amount: 1000, unit: "ml" },
        availability: "unknown",
        observedAt: now().toISOString(),
        barcode: null,
        url: null,
      });
      expect(result.warnings.join(" ")).toContain("limited");
    });

    test(`${store.id} requires explicit branch configuration before HTTP`, async () => {
      let called = false;
      const http: HttpClient = {
        async requestJson() {
          called = true;
          throw new Error("Must not send");
        },
      };
      for (const storeId of [undefined, "", "0", "924/elsewhere", " 924"]) {
        await expect(
          new store.Adapter({ http, storeId }).search("חלב"),
        ).rejects.toMatchObject({ code: "configuration_required" });
      }
      expect(called).toBe(false);
    });
  }

  test("normalizes verified gram and kilogram packages, never unknown or weighed sizes", async () => {
    const variants = [
      { weight: 220, unitOfMeasure: { names: { "2": "gram" } } },
      { weight: 1, unitOfMeasure: { names: { "2": "Kilogram" } } },
      { unitOfMeasure: { names: { "2": "unverified" } } },
      { weight: "1" },
      { weight: -1 },
      { numberOfItems: 6 },
      { isWeighable: true },
      { isWeighable: undefined },
    ];
    const result = await new TivTaamAdapter({
      storeId: "924",
      now,
      http: httpFor({
        total: variants.length,
        products: variants.map((variant) => product(variant)),
      }),
    }).search("אורז");
    expect(result.products.map((item) => item.packageSize)).toEqual([
      { amount: 220, unit: "g" },
      { amount: 1000, unit: "g" },
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(result.products[6]?.priceAgorot).toBeNull();
    expect(result.products[6]?.priceNote).toContain("Sold by weight");
  });

  test("missing or malformed prices stay unknown, valid zero stays zero", async () => {
    const prices: unknown[] = [
      null,
      undefined,
      "?",
      "6.921",
      -1,
      {},
      0,
      "17.90",
    ];
    const result = await new TivTaamAdapter({
      storeId: "924",
      http: httpFor({
        total: prices.length,
        products: prices.map((price) =>
          product({ branch: { id: 924, regularPrice: price } }),
        ),
      }),
    }).search("חלב");
    expect(result.products.map((item) => item.priceAgorot)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      0,
      1790,
    ]);
    expect(result.products[0]?.priceKind).toBe("unknown");
    expect(
      result.products.every((item) => item.availability === "unknown"),
    ).toBe(true);
    expect(result.warnings.join(" ")).toContain("no verified");
  });

  test("ignores unverified URLs/barcodes and only respects explicit out-of-stock", async () => {
    const result = await new TivTaamAdapter({
      storeId: "924",
      http: httpFor({
        total: 1,
        products: [
          product({
            url: "https://evil.example/steal",
            barcode: 7290000042435,
            branch: { id: 924, regularPrice: 6.92, isOutOfStock: true },
          }),
        ],
      }),
    }).search("חלב");
    expect(result.products[0]?.url).toBeNull();
    expect(result.products[0]?.barcode).toBeNull();
    expect(result.products[0]?.availability).toBe("out_of_stock");
  });

  test("rejects malformed envelopes, changed identity and contradictory currency", async () => {
    const bad: unknown[] = [
      null,
      [],
      { products: [] },
      { total: 0 },
      { total: -1, products: [] },
      { total: "1", products: [] },
      { total: 0, products: [product()] },
      { total: 1, products: [null] },
      { total: 1, products: [product({ id: 1.5 })] },
      { total: 1, products: [product({ localName: "" })] },
      { total: 1, products: [product({ branch: [] })] },
      { total: 1, products: [product({ retailerId: 1219 })] },
      { total: 1, products: [product({ branch: { id: 2585 } })] },
      { total: 1, products: [product({ currency: "USD" })] },
      { total: 1, products: [product({ branch: { currencyCode: "USD" } })] },
      { total: 1, currency: {}, products: [product()] },
      { error: "unauthorized" },
    ];
    for (const value of bad) {
      await expect(
        new TivTaamAdapter({
          storeId: "924",
          http: httpFor(value),
        }).search("חלב"),
      ).rejects.toMatchObject({ code: "invalid_response" });
    }
    const result = await new TivTaamAdapter({
      storeId: "924",
      http: httpFor({ total: 0, products: [], currencyCode: "ILS" }),
    }).search("אין");
    expect(result.products).toEqual([]);
  });

  test("preserves access and authentication failures rather than empty success", async () => {
    for (const status of [401, 403, 429]) {
      const adapter = new KeshetTeamimAdapter({
        storeId: "2585",
        http: createHttpClient({
          fetch: async () =>
            new Response("<html>challenge</html>", {
              status,
              headers: { "content-type": "text/html" },
            }),
        }),
      });
      await expect(adapter.search("חלב")).rejects.toMatchObject({
        code:
          status === 401
            ? "auth_required"
            : status === 403
              ? "access_blocked"
              : "rate_limited",
      });
    }
    const error = new StoreError("timeout", "Store request timed out.");
    await expect(
      new TivTaamAdapter({
        storeId: "924",
        http: {
          async requestJson() {
            throw error;
          },
        },
      }).search("חלב"),
    ).rejects.toBe(error);
  });

  test("rejects invalid input and cancellation without sending a request", async () => {
    let called = false;
    const adapter = new TivTaamAdapter({
      storeId: "924",
      http: {
        async requestJson() {
          called = true;
          return { total: 0, products: [] };
        },
      },
    });
    await expect(adapter.search(" ")).rejects.toMatchObject({
      code: "invalid_query",
    });
    await expect(adapter.search("חלב", { limit: 0 })).rejects.toMatchObject({
      code: "invalid_query",
    });
    await expect(
      adapter.search("חלב", { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ code: "cancelled" });
    expect(called).toBe(false);
  });
});
