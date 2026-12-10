import { expect, test } from "bun:test";
import { runCli } from "./cli.ts";
import { parseStores } from "./registry.ts";
import { StoreError } from "./types.ts";

test("CLI help never creates adapters or makes requests", async () => {
  const output: string[] = [];
  const exit = await runCli(["--help"], {
    stdout: (text) => output.push(text),
    createAdapters() {
      throw new Error("Must not instantiate adapters.");
    },
  });
  expect(exit).toBe(0);
  expect(output.join("")).toContain("No cart or checkout changes");
});

test.each(
  [
    [],
    ["rice", "milk"],
    ["rice", "--stores", "unknown"],
    ["rice", "--stores", "hahishook,hahishook"],
    ["rice", "--limit", "2.5"],
    ["rice", "--limit", "101"],
    ["rice", "--concurrency", "7"],
    ["rice", "--timeout-ms", "Infinity"],
    ["rice", "--unknown"],
  ].map((args) => [args]),
)("CLI rejects invalid arguments %p", async (args) => {
  const errors: string[] = [];
  const output: string[] = [];
  const code = await runCli(args, {
    createAdapters: () => [],
    stdout: (text) => output.push(text),
    stderr: (text) => errors.push(text),
  });
  expect(code).toBe(2);
  expect(errors.length).toBe(1);
  expect(output).toHaveLength(0);
});

test("CLI outputs successful product results as JSON", async () => {
  const output: string[] = [];
  const errors: string[] = [];
  const code = await runCli(["אורז", "--stores", "hahishook", "--limit", "2"], {
    stdout: (text) => output.push(text),
    stderr: (text) => errors.push(text),
    createAdapters: (stores = []) =>
      stores.map((id) => ({
        id,
        async search(query, options) {
          expect(query).toBe("אורז");
          expect(options?.limit).toBe(2);
          return { store: id, query, products: [], warnings: [] };
        },
      })),
  });
  expect(code).toBe(0);
  expect(JSON.parse(output[0] ?? "")).toMatchObject({
    query: "אורז",
    complete: true,
    results: [{ store: "hahishook", status: "ok" }],
  });
  expect(errors).toHaveLength(0);
});

test("CLI preserves partial JSON results and exits nonzero", async () => {
  const output: string[] = [];
  const errors: string[] = [];
  const code = await runCli(["rice", "--stores", "rami-levy"], {
    stdout: (text) => output.push(text),
    stderr: (text) => errors.push(text),
    createAdapters: (stores = []) =>
      stores.map((id) => ({
        id,
        async search() {
          throw new StoreError("configuration_required", "Choose a branch.");
        },
      })),
  });
  expect(code).toBe(1);
  expect(JSON.parse(output[0] ?? "")).toMatchObject({
    complete: false,
    results: [{ status: "error", error: { code: "configuration_required" } }],
  });
  expect(errors).toHaveLength(1);
});

test("store selection defaults to all supported retailers", () => {
  expect(parseStores()).toEqual([
    "shufersal",
    "rami-levy",
    "hahishook",
    "tiv-taam",
    "keshet-teamim",
    "osher-ad",
  ]);
});
