import { expect, test } from "bun:test";
import { createAdapters } from "./registry.ts";
import { searchStores } from "./search.ts";

test("missing per-store configuration is isolated instead of aborting the registry", async () => {
  const adapters = createAdapters(
    ["rami-levy", "tiv-taam", "keshet-teamim", "osher-ad"],
    {},
  );
  const result = await searchStores(adapters, "rice");
  expect(result.complete).toBe(false);
  expect(result.results).toHaveLength(4);
  for (const shop of result.results) {
    expect(shop).toMatchObject({
      status: "error",
      error: { code: "configuration_required" },
    });
  }
});

test("unsupported Shufersal branch configuration is reported as a store failure", async () => {
  const result = await searchStores(
    createAdapters(["shufersal"], { SHUFERSAL_STORE_ID: "unselected-branch" }),
    "rice",
  );
  expect(result.results[0]).toMatchObject({
    store: "shufersal",
    status: "error",
    error: { code: "configuration_required" },
  });
});
