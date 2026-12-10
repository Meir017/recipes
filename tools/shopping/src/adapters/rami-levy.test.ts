import { describe, expect, test } from "bun:test";
import type { HttpClient } from "../http.ts";
import { StoreError } from "../types.ts";
import { RamiLevyAdapter } from "./rami-levy.ts";

const now = () => new Date("2026-12-10T18:00:00.000Z");
const product = (fields: Record<string, unknown> = {}) => ({
  id: 123,
  barcode: "0729000123456",
  name: "מוצר בדיקה",
  price: { price: 7.1 },
  prop: { by_kilo: 0, sw_shakil: 0 },
  available_in: [331],
  ...fields,
});
const catalog = (data: unknown[], total = data.length) => ({
  status: 200,
  total,
  data,
});
function adapter(response: unknown) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const http: HttpClient = {
    async requestJson(url, init) {
      calls.push({ url, init });
      return response;
    },
  };
  return { client: new RamiLevyAdapter({ http, now, storeId: "331" }), calls };
}

describe("Rami Levy read-only catalog", () => {
  test.each([
    undefined,
    "",
    "0",
    "-1",
    "3.1",
    "331&store=1",
    "9007199254740992",
  ])("requires explicit valid store configuration: %s", (storeId) => {
    expect(() => new RamiLevyAdapter({ storeId })).toThrow(StoreError);
    try {
      new RamiLevyAdapter({ storeId });
    } catch (error) {
      expect(error).toMatchObject({ code: "configuration_required" });
    }
  });

  test("sends a branch-specific Hebrew catalog read with no account or cart requests", async () => {
    const { client, calls } = adapter(catalog([product()]));
    const signal = new AbortController().signal;
    const result = await client.search(" חלב & לחם ", { limit: 3, signal });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.href).toBe("https://www.rami-levy.co.il/api/catalog");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(calls[0]?.init?.signal).toBe(signal);
    expect(new Headers(calls[0]?.init?.headers).get("Locale")).toBe("he");
    expect(
      new Headers(calls[0]?.init?.headers).get("Authorization"),
    ).toBeNull();
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      q: "חלב & לחם",
      store: "331",
      aggs: 0,
      size: 3,
      from: 0,
    });
    expect(result.products[0]).toMatchObject({
      id: "123",
      barcode: "0729000123456",
      priceAgorot: 710,
      currency: "ILS",
      packageSize: null,
      availability: "unknown",
      observedAt: now().toISOString(),
      storeId: "331",
    });
  });

  test.each([
    [{ by_kilo: 1 }, "18.95"],
    [{ sw_shakil: 1 }, 3.9],
  ])(
    "preserves weighted decimal prices without deriving package from purchase increment",
    async (prop, price) => {
      const { client } = adapter(
        catalog([product({ prop, price: { price }, multiplication: 0.25 })]),
      );
      const offer = (await client.search("ירק")).products[0];
      expect(offer?.priceAgorot).toBe(price === "18.95" ? 1895 : 390);
      expect(offer?.packageSize).toBeNull();
      expect(offer?.priceNote).toContain("Weighted");
    },
  );

  test.each([
    undefined,
    null,
    {},
    { price: null },
    { price: "bad" },
    { price: -1 },
    { price: 1.234 },
  ])("keeps missing or invalid monetary values unknown: %j", async (price) => {
    const { client } = adapter(catalog([product({ price })]));
    expect((await client.search("מוצר")).products[0]).toMatchObject({
      priceAgorot: null,
      priceKind: "unknown",
    });
  });

  test.each([
    [7290001234567, "7290001234567"],
    [Number.MAX_SAFE_INTEGER + 1, null],
    [undefined, null],
  ])(
    "converts only losslessly represented source barcodes: %s",
    async (barcode, expected) => {
      const { client } = adapter(catalog([product({ barcode })]));
      expect((await client.search("מוצר")).products[0]?.barcode).toBe(expected);
    },
  );

  test("does not substitute product id for a missing barcode or invent product URLs", async () => {
    const { client } = adapter(catalog([product({ barcode: null })]));
    expect((await client.search("מוצר")).products[0]).toMatchObject({
      id: "123",
      barcode: null,
      url: null,
    });
  });

  test("marks a product excluded from the selected branch unavailable", async () => {
    const { client } = adapter(catalog([product({ available_in: [999] })]));
    expect((await client.search("מוצר")).products[0]?.availability).toBe(
      "out_of_stock",
    );
  });

  test("accepts only a valid no-result schema", async () => {
    const { client } = adapter(catalog([]));
    expect((await client.search("לא נמצא")).products).toEqual([]);
  });

  test("bounds returned results and discloses truncation", async () => {
    const { client } = adapter(catalog([product(), product({ id: 456 })], 3));
    const result = await client.search("מוצר", { limit: 1 });
    expect(result.products).toHaveLength(1);
    expect(
      result.warnings.some((warning) => warning.includes("first page")),
    ).toBe(true);
  });

  test.each([
    {},
    [],
    { status: 200, data: [] },
    { status: 500, total: 0, data: [] },
    catalog([], -1),
    catalog([product()], 0),
    catalog([{}]),
    catalog([product({ price: 7 })]),
    catalog([product({ prop: [] })]),
    catalog([product({ available_in: "331" })]),
    catalog([product({ available_in: ["331"] })]),
  ])("rejects malformed catalog response: %j", async (response) => {
    const { client } = adapter(response);
    await expect(client.search("חלב")).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  test.each([
    [401, "auth_required"],
    [403, "access_blocked"],
    [429, "rate_limited"],
  ])("sanitizes application-level status %s", async (status, code) => {
    const { client } = adapter({ status, message: "private token secret" });
    try {
      await client.search("חלב");
    } catch (error) {
      expect(error).toMatchObject({ code });
      expect(String(error)).not.toContain("private");
      return;
    }
    throw new Error("Expected a catalog error");
  });

  test("rejects bad input or cancellation before making a request", async () => {
    const { client, calls } = adapter(catalog([]));
    await expect(client.search("")).rejects.toMatchObject({
      code: "invalid_query",
    });
    await expect(client.search("חלב", { limit: 101 })).rejects.toMatchObject({
      code: "invalid_query",
    });
    await expect(
      client.search("חלב", { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ code: "cancelled" });
    expect(calls).toHaveLength(0);
  });

  test("propagates sanitized transport failures without retrying", async () => {
    let calls = 0;
    const error = new StoreError("timeout", "Store request timed out.");
    const client = new RamiLevyAdapter({
      storeId: "331",
      http: {
        async requestJson() {
          calls++;
          throw error;
        },
      },
    });
    await expect(client.search("חלב")).rejects.toBe(error);
    expect(calls).toBe(1);
  });
});
