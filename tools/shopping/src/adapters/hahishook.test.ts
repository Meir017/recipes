import { describe, expect, test } from "bun:test";
import type { HttpClient } from "../http.ts";
import { StoreError } from "../types.ts";
import { HahishookAdapter } from "./hahishook.ts";

const observedAt = "2026-12-10T12:00:00.000Z";

function product(overrides: Record<string, unknown> = {}) {
  return {
    id: 101,
    name: "מוצר בדיקה",
    permalink: "https://hahishook.com/product/test/",
    sku: "0123456789012",
    prices: {
      currency_code: "ILS",
      currency_minor_unit: 2,
      price: "1290",
      price_range: null,
    },
    is_in_stock: true,
    ...overrides,
  };
}

function adapter(response: unknown) {
  return new HahishookAdapter({
    http: { requestJson: async () => response },
    now: () => new Date(observedAt),
  });
}

async function expectInvalid(response: unknown) {
  const promise = adapter(response).search("בדיקה");
  await expect(promise).rejects.toBeInstanceOf(StoreError);
  await expect(promise).rejects.toMatchObject({ code: "invalid_response" });
}

describe("Hahishook public product search", () => {
  test("encodes Hebrew query and limit, forwards abort, and uses no credentials", async () => {
    let request: URL | undefined;
    let init: RequestInit | undefined;
    const http: HttpClient = {
      async requestJson(url, options) {
        request = url;
        init = options;
        return [product(), product({ id: 102 })];
      },
    };
    const signal = new AbortController().signal;
    const result = await new HahishookAdapter({ http }).search("חלב & לחם", {
      limit: 1,
      signal,
    });
    expect(request?.origin).toBe("https://hahishook.com");
    expect(request?.pathname).toBe("/wp-json/wc/store/v1/products");
    expect(request?.searchParams.get("search")).toBe("חלב & לחם");
    expect(request?.search).toContain("%D7%97%D7%9C%D7%91");
    expect(request?.searchParams.get("per_page")).toBe("1");
    expect(init).toMatchObject({ method: "GET", credentials: "omit", signal });
    expect(result.query).toBe("חלב & לחם");
    expect(result.products).toHaveLength(1);
  });

  test("maps price, explicit stock, observation and context without inventing package or barcode", async () => {
    const result = await new HahishookAdapter({
      http: {
        requestJson: async () => [
          product(),
          product({ id: 102, is_in_stock: false }),
        ],
      },
      now: () => new Date(observedAt),
    }).search("בדיקה");
    expect(result.products[0]).toMatchObject({
      store: "hahishook",
      id: "101",
      name: "מוצר בדיקה",
      url: "https://hahishook.com/product/test/",
      priceAgorot: 1290,
      currency: "ILS",
      availability: "in_stock",
      barcode: null,
      packageSize: null,
      priceKind: "unknown",
      observedAt,
      source: "online",
      storeId: null,
    });
    expect(result.products[1]?.availability).toBe("out_of_stock");
    expect(result.warnings).toEqual([]);
  });

  test.each([
    [0, "12", 1200],
    [1, "123", 1230],
    [2, "1299", 1299],
    [3, "12990", 1299],
    [2, "0", 0],
    [20, "100000000000000000000", 100],
  ])(
    "converts precision %i and amount %s exactly",
    async (precision, amount, expected) => {
      const result = await adapter([
        product({
          prices: {
            currency_code: "ILS",
            currency_minor_unit: precision,
            price: amount,
          },
        }),
      ]).search("בדיקה");
      expect(result.products[0]?.priceAgorot).toBe(expected);
    },
  );

  test.each([
    { currency_code: "USD", currency_minor_unit: 2, price: "100" },
    { currency_minor_unit: 2, price: "100" },
    { currency_code: "ILS", price: "100" },
    { currency_code: "ILS", currency_minor_unit: "2", price: "100" },
    { currency_code: "ILS", currency_minor_unit: -1, price: "100" },
    { currency_code: "ILS", currency_minor_unit: 1.5, price: "100" },
    { currency_code: "ILS", currency_minor_unit: 21, price: "100" },
    { currency_code: "ILS", currency_minor_unit: 3, price: "12999" },
    ...["-100", "12.90", "NaN", "1e2", " 100 ", "9007199254740992", 100].map(
      (price) => ({
        currency_code: "ILS",
        currency_minor_unit: 2,
        price,
      }),
    ),
  ])("rejects invalid currency, precision or money: %j", async (prices) => {
    await expectInvalid([product({ prices })]);
  });

  test.each([undefined, null, ""])(
    "preserves absent price %j, unknown stock and absent URL",
    async (price) => {
      const result = await adapter([
        product({
          prices: { currency_code: "ILS", currency_minor_unit: 2, price },
          is_in_stock: null,
          permalink: null,
        }),
      ]).search("בדיקה");
      expect(result.products[0]).toMatchObject({
        priceAgorot: null,
        availability: "unknown",
        url: null,
      });
      expect(result.warnings).toEqual(["Product 101 has no published price."]);
    },
  );

  test("does not turn a variable-product price range into a package quote", async () => {
    const result = await adapter([
      product({
        prices: {
          currency_code: "ILS",
          currency_minor_unit: 2,
          price: "100",
          price_range: { min_amount: "100", max_amount: "200" },
        },
      }),
    ]).search("בדיקה");
    expect(result.products[0]?.priceAgorot).toBeNull();
    expect(result.warnings[0]).toContain("price range");
  });

  test.each([
    null,
    {},
    { products: [] },
    { code: "rest_forbidden" },
    [null],
    [product({ id: "101" })],
    [product({ id: 0 })],
    [product({ name: "" })],
    [product({ prices: null })],
    [product({ is_in_stock: "false" })],
    [product({ permalink: "https://hahishook.com.attacker.invalid/product/" })],
    [product({ permalink: "https://user:password@hahishook.com/product/" })],
    [product({ permalink: "http://hahishook.com/product/" })],
    [product({ permalink: "javascript:alert(1)" })],
    [product({ permalink: "/product/test/" })],
  ])("rejects schema drift and unsafe links: %j", async (response) => {
    await expectInvalid(response);
  });

  test("returns an actual empty collection without masking errors", async () => {
    expect(await adapter([]).search("אין תוצאות")).toEqual({
      store: "hahishook",
      query: "אין תוצאות",
      products: [],
      warnings: [],
    });
    for (const code of ["access_blocked", "rate_limited", "timeout"] as const) {
      const failure = new StoreError(code, "Sanitized transport failure.");
      const store = new HahishookAdapter({
        http: {
          requestJson: async () => {
            throw failure;
          },
        },
      });
      await expect(store.search("בדיקה")).rejects.toBe(failure);
    }
  });

  test("rejects invalid queries, limits and prior cancellation without requesting", async () => {
    let calls = 0;
    const store = new HahishookAdapter({
      http: {
        requestJson: async () => {
          calls++;
          return [];
        },
      },
    });
    await expect(store.search(" ")).rejects.toMatchObject({
      code: "invalid_query",
    });
    await expect(store.search("בדיקה", { limit: 101 })).rejects.toMatchObject({
      code: "invalid_query",
    });
    const controller = new AbortController();
    controller.abort();
    await expect(
      store.search("בדיקה", { signal: controller.signal }),
    ).rejects.toMatchObject({ code: "cancelled" });
    expect(calls).toBe(0);
  });
});
