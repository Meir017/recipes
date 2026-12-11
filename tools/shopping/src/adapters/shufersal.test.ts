import { describe, expect, test } from "bun:test";
import type { HttpClient } from "../http.ts";
import { StoreError } from "../types.ts";
import { ShufersalAdapter } from "./shufersal.ts";

const now = () => new Date("2026-12-10T18:00:00.000Z");
const product = (fields: Record<string, unknown> = {}) => ({
  code: "P_123",
  name: "מוצר בדיקה",
  price: { currencyIso: "ILS", value: 7.35 },
  unitDescription: "1 ליטר",
  sellingMethod: { code: "BY_UNIT" },
  stock: { stockLevelStatus: { code: "inStock" } },
  ...fields,
});
const catalog = (results: unknown[], total = results.length) => ({
  results,
  pagination: { totalNumberOfResults: total },
});
function adapter(response: unknown) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const http: HttpClient = {
    async requestJson(url, init) {
      calls.push({ url, init });
      return response;
    },
  };
  return { client: new ShufersalAdapter({ http, now }), calls };
}

describe("Shufersal public catalog", () => {
  test("encodes Hebrew once, forwards limit/signal, and preserves regular ILS price", async () => {
    const { client, calls } = adapter(
      catalog([product({ effectivePrice: 1 })], 10),
    );
    const controller = new AbortController();
    const result = await client.search(" חלב & לחם ", {
      limit: 1,
      signal: controller.signal,
    });
    expect(calls[0]?.url.origin).toBe("https://www.shufersal.co.il");
    expect(calls[0]?.url.pathname).toBe("/online/he/search/results");
    expect(calls[0]?.url.searchParams.get("q")).toBe("חלב & לחם:relevance");
    expect(calls[0]?.url.searchParams.get("limit")).toBe("1");
    expect(calls[0]?.url.searchParams.get("page")).toBe("0");
    expect(calls[0]?.init?.signal).toBe(controller.signal);
    expect(result.products[0]).toMatchObject({
      priceAgorot: 735,
      barcode: null,
      storeId: null,
      source: "online",
      packageSize: { amount: 1000, unit: "ml" },
      observedAt: now().toISOString(),
    });
    expect(
      result.warnings.some((warning) => warning.includes("first page")),
    ).toBe(true);
  });

  test.each([
    ["0.25 ק״ג", { amount: 250, unit: "g" }],
    ["500 גרם", { amount: 500, unit: "g" }],
    ["250 מ״ל", { amount: 250, unit: "ml" }],
    ["6 יחידות", { amount: 6, unit: "unit" }],
    ["2 מארזים", null],
    ["1 ליטר + מתנה", null],
  ] as const)(
    "normalizes only explicit package descriptions: %s",
    async (description, expected) => {
      const { client } = adapter(
        catalog([product({ unitDescription: description })]),
      );
      expect((await client.search("מוצר")).products[0]?.packageSize).toEqual(
        expected,
      );
    },
  );

  test.each([
    ["/קטגוריות/מוצר/p/P_123", "/online/he/קטגוריות/מוצר/p/P_123"],
    ["/online/he/p/P_123", "/online/he/p/P_123"],
    ["p/P_123", "/online/he/p/P_123"],
  ])(
    "resolves catalog product path %s in the storefront",
    async (url, path) => {
      const { client } = adapter(catalog([product({ url })]));
      const offer = (await client.search("מוצר")).products[0];
      expect(offer?.url).toBe(
        new URL(path, "https://www.shufersal.co.il").href,
      );
    },
  );

  test("retains decimal weighted price without inventing a fixed package", async () => {
    const { client } = adapter(
      catalog([
        product({
          price: { value: "12.90" },
          unitDescription: "1 ק״ג",
          sellingMethod: { code: "BY_WEIGHT" },
        }),
      ]),
    );
    const offer = (await client.search("ירק")).products[0];
    expect(offer?.priceAgorot).toBe(1290);
    expect(offer?.packageSize).toBeNull();
    expect(offer?.priceNote).toContain("Weighted");
  });

  test.each([
    undefined,
    null,
    {},
    { value: null },
    { value: "not a price" },
    { value: 1.234 },
  ])(
    "keeps unavailable or unrepresentable price unknown: %j",
    async (price) => {
      const { client } = adapter(catalog([product({ price })]));
      expect((await client.search("מוצר")).products[0]).toMatchObject({
        priceAgorot: null,
        priceKind: "unknown",
      });
    },
  );

  test("respects the limit even when the response exceeds it", async () => {
    const { client } = adapter(
      catalog([product(), product({ code: "P_456" })]),
    );
    expect((await client.search("מוצר", { limit: 1 })).products).toHaveLength(
      1,
    );
  });

  test("accepts a verified empty response", async () => {
    const { client } = adapter(catalog([]));
    expect((await client.search("לא נמצא")).products).toEqual([]);
  });

  test.each([
    {},
    { results: [] },
    catalog([], -1),
    catalog([product()], 0),
    catalog([{}]),
    catalog([product({ code: 123 })]),
    catalog([product({ price: { currencyIso: "USD", value: 1 } })]),
    catalog([product({ price: [] })]),
  ])(
    "rejects malformed schemas rather than reporting no matches: %j",
    async (response) => {
      const { client } = adapter(response);
      await expect(client.search("חלב")).rejects.toMatchObject({
        code: "invalid_response",
      });
    },
  );

  test("does not mistake product SKU for barcode or allow external product links", async () => {
    const { client } = adapter(
      catalog([
        product({
          code: "P_7291234567890",
          url: "https://example.com/product",
        }),
      ]),
    );
    expect((await client.search("מוצר")).products[0]).toMatchObject({
      barcode: null,
      url: null,
    });
  });

  test.each([
    ["inStock", "in_stock"],
    ["outOfStock", "out_of_stock"],
    ["new-status", "unknown"],
  ] as const)("uses only explicit stock status %s", async (stock, expected) => {
    const { client } = adapter(
      catalog([product({ stock: { stockLevelStatus: { code: stock } } })]),
    );
    expect((await client.search("מוצר")).products[0]?.availability).toBe(
      expected,
    );
  });

  test("rejects unsupported branch selection rather than labeling unselected prices", () => {
    expect(() => new ShufersalAdapter({ storeId: "123" })).toThrow(StoreError);
  });

  test("invalid queries and cancelled searches never reach transport", async () => {
    const { client, calls } = adapter(catalog([]));
    await expect(client.search(" ")).rejects.toMatchObject({
      code: "invalid_query",
    });
    await expect(client.search("חלב", { limit: 0 })).rejects.toMatchObject({
      code: "invalid_query",
    });
    await expect(
      client.search("חלב", { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ code: "cancelled" });
    expect(calls).toHaveLength(0);
  });

  test.each(["access_blocked", "rate_limited", "timeout"] as const)(
    "preserves sanitized transport error %s",
    async (code) => {
      const error = new StoreError(code, "Store request failed.");
      const client = new ShufersalAdapter({
        http: {
          async requestJson() {
            throw error;
          },
        },
      });
      await expect(client.search("חלב")).rejects.toBe(error);
    },
  );
});
