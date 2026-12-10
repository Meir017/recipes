import { describe, expect, test } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { OsherAdAdapter } from "./osher-ad.ts";

const now = () => new Date("2026-12-10T18:00:00Z");
const encode = (xml: string) => new TextEncoder().encode(xml);
const item = (extra = "", code = "0007290000001", name = "חלב בדיקה") =>
  `<Item><PriceUpdateDate>2026-12-09 08:15:00</PriceUpdateDate>
  <ItemCode>${code}</ItemCode><ItemType>1</ItemType><ItemName>${name}</ItemName>
  <UnitQty>ליטר</UnitQty><Quantity>1.00</Quantity>
  <UnitOfMeasure>100 מ"ל</UnitOfMeasure><UnitOfMeasurePrice>0.65</UnitOfMeasurePrice>
  <bIsWeighted>0</bIsWeighted><ItemPrice>6.50</ItemPrice>
  <ItemStatus>1</ItemStatus>${extra}</Item>`;
const snapshot = (items = item()) =>
  `<?xml version="1.0" encoding="UTF-8"?>
  <Root><ChainId>7290103152017</ChainId><SubChainId>001</SubChainId>
  <StoreId>014</StoreId><BikoretNo>0</BikoretNo><Items>${items}</Items></Root>`;
const adapter = (xml = snapshot()) =>
  new OsherAdAdapter({
    snapshotPath: "PriceFull-fixture.xml",
    storeId: "014",
    now,
    readSnapshot: async () => encode(xml),
  });

describe("Osher Ad local PriceFull snapshots (offline synthetic fixtures)", () => {
  test("searches Hebrew, preserves barcode zeros and original source date", async () => {
    const result = await adapter(
      snapshot(item() + item("", "0007290000002", "חלב עמיד בדיקה")),
    ).search("  חלב בדיקה ", { limit: 1 });
    expect(result.query).toBe("חלב בדיקה");
    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({
      store: "osher-ad",
      id: "0007290000001",
      barcode: "0007290000001",
      name: "חלב בדיקה",
      priceAgorot: 650,
      currency: "ILS",
      availability: "unknown",
      observedAt: now().toISOString(),
      sourceUpdatedAt: "2026-12-09 08:15:00",
      source: "price-transparency",
      storeId: "014",
      packageSize: null,
    });
    expect(result.warnings.join(" ")).toContain("not an online checkout");
    expect(result.warnings.join(" ")).toContain(
      "not the snapshot download time",
    );
    expect((await adapter().search("0007290000001")).products).toHaveLength(1);
    expect((await adapter().search("אין כזה")).products).toEqual([]);
  });

  test("reads gzip through bounded streaming decompression", async () => {
    const compressed = Bun.gzipSync(encode(snapshot()));
    const store = new OsherAdAdapter({
      snapshotPath: "PriceFull.xml.gz",
      storeId: "14",
      readSnapshot: async () => compressed,
    });
    expect((await store.search("חלב")).products[0]?.priceAgorot).toBe(650);
  });

  test("reads a real local file and reports a missing file as configuration", async () => {
    const directory = join(
      process.cwd(),
      ".cache",
      `osher-test-${crypto.randomUUID()}`,
    );
    const path = join(directory, "PriceFull.xml");
    await mkdir(directory, { recursive: true });
    try {
      await Bun.write(path, snapshot());
      const store = new OsherAdAdapter({ snapshotPath: path, storeId: "014" });
      expect((await store.search("חלב")).products).toHaveLength(1);
      await rm(path);
      await expect(store.search("חלב")).rejects.toMatchObject({
        code: "configuration_required",
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test.each([
    {},
    { snapshotPath: "PriceFull.xml" },
    { storeId: "014" },
    { snapshotPath: "PriceFull.xml", storeId: "online" },
  ])("requires an explicit path and numeric branch (%j)", async (config) => {
    await expect(
      new OsherAdAdapter(config).search("חלב"),
    ).rejects.toMatchObject({
      code: "configuration_required",
    });
  });

  test.each([
    snapshot().replace("7290103152017", "7290027600007"),
    snapshot().replace("<StoreId>014</StoreId>", "<StoreId>015</StoreId>"),
    snapshot().replace("<StoreId>014</StoreId>", ""),
    snapshot().replace("</Root>", ""),
    "<html><body>Sign in</body></html>",
    snapshot()
      .replace("<Items>", "<NotItems>")
      .replace("</Items>", "</NotItems>"),
    snapshot().replace("<ItemName>חלב בדיקה</ItemName>", ""),
    snapshot().replace(
      "<ItemCode>0007290000001</ItemCode>",
      "<ItemCode><Nested>1</Nested></ItemCode>",
    ),
    snapshot().replace("<Items>", '<Items Count="2">'),
    snapshot().replace("<Items>", "<Items><Unexpected/>"),
    snapshot().replace("2026-12-09 08:15:00", "2026-02-31 08:15:00"),
    snapshot().replace("2026-12-09 08:15:00", "yesterday"),
  ])("rejects malformed or wrong-context snapshots", async (xml) => {
    await expect(adapter(xml).search("חלב")).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  test.each(["-1", "6.501", "NaN", "1e2", "", "1,000", "9007199254740991"])(
    "rejects invalid or unrepresentable price %s",
    async (price) => {
      const xml = snapshot().replace(
        "<ItemPrice>6.50</ItemPrice>",
        `<ItemPrice>${price}</ItemPrice>`,
      );
      await expect(adapter(xml).search("חלב")).rejects.toMatchObject({
        code: "invalid_response",
      });
    },
  );

  test("accepts exact zero-padded decimal agorot without rounding", async () => {
    const result = await adapter(
      snapshot().replace("6.50</ItemPrice>", "6.5000</ItemPrice>"),
    ).search("חלב");
    expect(result.products[0]?.priceAgorot).toBe(650);
  });

  test.each([
    `<!DOCTYPE Root [<!ENTITY xxe SYSTEM "file:///sensitive">]>${snapshot()}`,
    `<!DOCTYPE Root SYSTEM "https://example.invalid/evil.dtd">${snapshot()}`,
    snapshot().replace("חלב בדיקה", "&undefined;"),
    snapshot().replace("חלב בדיקה", "&unclosed"),
  ])(
    "rejects DTD and external or unknown entities without resolving them",
    async (xml) => {
      await expect(adapter(xml).search("חלב")).rejects.toMatchObject({
        code: "invalid_response",
      });
    },
  );

  test("decodes standard XML character escapes, not custom entities", async () => {
    const result = await adapter(
      snapshot(item("", "01", "חלב &amp; קקאו")),
    ).search("חלב");
    expect(result.products[0]?.name).toBe("חלב & קקאו");
  });

  test.each(["<Items/>", '<Items Count="0"/>', "<Items></Items>"])(
    "accepts an explicitly empty valid Items collection %s",
    async (empty) => {
      const xml = snapshot().replace(/<Items>[\s\S]*<\/Items>/, empty);
      expect((await adapter(xml).search("חלב")).products).toEqual([]);
    },
  );

  test("never mistakes an internal item code or unit price for a package/barcode", async () => {
    const xml = snapshot()
      .replace("<ItemType>1</ItemType>", "<ItemType>0</ItemType>")
      .replace("<bIsWeighted>0</bIsWeighted>", "<bIsWeighted>1</bIsWeighted>");
    const result = await adapter(xml).search("חלב");
    expect(result.products[0]).toMatchObject({
      barcode: null,
      packageSize: null,
      availability: "unknown",
    });
    expect(result.products[0]?.priceNote).toContain("Sold by weight");
  });

  test("labels missing source freshness instead of using local time as source time", async () => {
    const result = await adapter(
      snapshot().replace(
        "<PriceUpdateDate>2026-12-09 08:15:00</PriceUpdateDate>",
        "",
      ),
    ).search("חלב");
    expect(result.products[0]?.observedAt).toBe(now().toISOString());
    expect(result.products[0]?.priceNote).toContain(
      "local file observation only",
    );
    expect(result.warnings.join(" ")).toContain("Source freshness unknown");
  });

  test("validates all entries even if a limit was reached or query did not match", async () => {
    const xml = snapshot(
      item() + item().replace("6.50</ItemPrice>", "bad</ItemPrice>"),
    );
    await expect(
      adapter(xml).search("חלב", { limit: 1 }),
    ).rejects.toMatchObject({
      code: "invalid_response",
    });
    await expect(adapter(xml).search("unmatched")).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  test("reports corrupt gzip and enforces compressed and decompressed bounds", async () => {
    const make = (data: Uint8Array) =>
      new OsherAdAdapter({
        snapshotPath: "PriceFull.xml.gz",
        storeId: "014",
        readSnapshot: async () => data,
      });
    await expect(
      make(new Uint8Array([0x1f, 0x8b, 0])).search("חלב"),
    ).rejects.toMatchObject({
      code: "invalid_response",
      message: expect.stringContaining("gzip"),
    });
    await expect(
      make(new Uint8Array(16 * 1024 * 1024 + 1)).search("חלב"),
    ).rejects.toMatchObject({
      code: "invalid_response",
      message: expect.stringContaining("16 MiB"),
    });
    await expect(
      make(Bun.gzipSync(new Uint8Array(64 * 1024 * 1024 + 1))).search("חלב"),
    ).rejects.toMatchObject({
      code: "invalid_response",
      message: expect.stringContaining("size limit"),
    });
  });

  test("rejects invalid search inputs and respects cancellation before reading", async () => {
    for (const [query, limit] of [
      ["", 1],
      ["חלב", 0],
      ["חלב", 101],
    ] as const) {
      await expect(adapter().search(query, { limit })).rejects.toMatchObject({
        code: "invalid_query",
      });
    }
    await expect(
      adapter().search("חלב", { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({
      code: "cancelled",
    });
  });
});
