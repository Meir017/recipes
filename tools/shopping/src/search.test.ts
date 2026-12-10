import { expect, test } from "bun:test";
import { searchStores } from "./search.ts";
import { StoreError, type StoreAdapter, type StoreId } from "./types.ts";

function adapter(
  id: StoreId,
  search: StoreAdapter["search"] = async (query) => ({
    store: id,
    query,
    products: [],
    warnings: [],
  }),
): StoreAdapter {
  return { id, search };
}

test("multi-store search bounds concurrency and preserves requested store order", async () => {
  let active = 0;
  let peak = 0;
  const stores = (["shufersal", "rami-levy", "hahishook"] as const).map((id) =>
    adapter(id, async (query, options) => {
      active++;
      peak = Math.max(peak, active);
      expect(query).toBe("אורז");
      expect(options?.limit).toBe(3);
      await Bun.sleep(id === "shufersal" ? 15 : 2);
      active--;
      return {
        store: id,
        query,
        products: [],
        warnings: ["Public prices only."],
      };
    }),
  );
  const result = await searchStores(stores, "  אורז  ", {
    concurrency: 2,
    limit: 3,
  });
  expect(peak).toBe(2);
  expect(result.complete).toBe(true);
  expect(result.results.map((entry) => entry.store)).toEqual(
    stores.map((store) => store.id),
  );
  expect(result.results[0]).toMatchObject({
    warnings: ["Public prices only."],
  });
});

test("one failed store does not discard another store's successful result", async () => {
  const result = await searchStores(
    [
      adapter("rami-levy", async () => {
        throw new StoreError("configuration_required", "Select a branch.");
      }),
      adapter("hahishook"),
    ],
    "rice",
  );
  expect(result.complete).toBe(false);
  expect(result.results[0]).toMatchObject({
    status: "error",
    error: { code: "configuration_required" },
  });
  expect(result.results[1]).toMatchObject({ status: "ok" });
});

test("adapter deadlines abort the operation and report timeout", async () => {
  let aborted = false;
  const result = await searchStores(
    [
      adapter("shufersal", async (_query, options) => {
        options?.signal?.addEventListener("abort", () => (aborted = true));
        return new Promise(() => {});
      }),
    ],
    "rice",
    { timeoutMs: 5 },
  );
  expect(aborted).toBe(true);
  expect(result.results[0]).toMatchObject({
    status: "error",
    error: { code: "timeout" },
  });
});

test("unknown adapter exceptions cannot expose credentials", async () => {
  const result = await searchStores(
    [
      adapter("hahishook", async () => {
        throw new Error("secret account token");
      }),
    ],
    "rice",
  );
  expect(JSON.stringify(result)).not.toContain("secret account token");
  expect(result.complete).toBe(false);
});

test("invalid inputs do not start any store requests", async () => {
  let calls = 0;
  const stores = [
    adapter("hahishook", async (query) => {
      calls++;
      return { store: "hahishook", query, products: [], warnings: [] };
    }),
  ];
  await expect(searchStores(stores, " ")).rejects.toMatchObject({
    code: "invalid_query",
  });
  await expect(
    searchStores(stores, "rice", { limit: 0 }),
  ).rejects.toMatchObject({
    code: "invalid_query",
  });
  await expect(
    searchStores(stores, "rice", { concurrency: 0 }),
  ).rejects.toMatchObject({ code: "invalid_query" });
  await expect(searchStores([], "rice")).rejects.toMatchObject({
    code: "configuration_required",
  });
  await expect(
    searchStores([...stores, ...stores], "rice"),
  ).rejects.toMatchObject({
    code: "configuration_required",
  });
  expect(calls).toBe(0);
});

test("cancellation prevents queued adapters from making requests", async () => {
  const controller = new AbortController();
  let queuedCalled = false;
  const result = await searchStores(
    [
      adapter("shufersal", async (query) => {
        controller.abort();
        return { store: "shufersal", query, products: [], warnings: [] };
      }),
      adapter("hahishook", async (query, options) => {
        if (!options?.signal?.aborted) queuedCalled = true;
        throw new StoreError("cancelled", `Cancelled ${query}`);
      }),
    ],
    "rice",
    { concurrency: 1, signal: controller.signal },
  );
  expect(queuedCalled).toBe(false);
  expect(result.complete).toBe(false);
});
