import { parseArgs } from "node:util";
import { createAdapters, parseStores, type Environment } from "./registry.ts";
import { searchStores } from "./search.ts";
import { StoreError } from "./types.ts";

const HELP = `Usage: bun run search "<query>" [options]

Read-only product search across Israeli grocery stores. Outputs JSON.

Options:
  --stores <ids>       Comma-separated store IDs (default: all six)
  --limit <number>     Maximum results per store, 1-100 (default: 20)
  --concurrency <n>    Concurrent stores, 1-6 (default: 3)
  --timeout-ms <n>     Deadline per store in milliseconds (default: 20000)
  --help              Show this help without making requests

Stores:
  shufersal, rami-levy, hahishook, tiv-taam, keshet-teamim, osher-ad

Store configuration is read from environment variables. Osher Ad uses a local
official XML/gzip price snapshot, not an online ordering or stock API.
See tools\\shopping\\README.md for configuration and limitations.

Exit codes: 0 = all selected stores succeeded; 1 = one or more store failures;
2 = invalid arguments/configuration before search. No cart or checkout changes.
`;

export interface CliDependencies {
  environment?: Environment;
  createAdapters?: typeof createAdapters;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
}

function integerOption(value: string | undefined, name: string) {
  if (value === undefined) return undefined;
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new StoreError(
      "invalid_query",
      `${name} must be a positive integer.`,
    );
  }
  return Number(value);
}

export async function runCli(
  args: string[],
  dependencies: CliDependencies = {},
): Promise<number> {
  const stdout = dependencies.stdout ?? ((text) => console.log(text));
  const stderr = dependencies.stderr ?? ((text) => console.error(text));
  try {
    let parsed;
    try {
      parsed = parseArgs({
        args,
        allowPositionals: true,
        strict: true,
        options: {
          help: { type: "boolean" },
          stores: { type: "string" },
          limit: { type: "string" },
          concurrency: { type: "string" },
          "timeout-ms": { type: "string" },
        },
      });
    } catch {
      throw new StoreError(
        "invalid_query",
        "Invalid arguments. Run with --help for supported options.",
      );
    }
    if (parsed.values.help) {
      stdout(HELP);
      return 0;
    }
    if (parsed.positionals.length !== 1) {
      throw new StoreError(
        "invalid_query",
        "Provide exactly one quoted search query. Run with --help for usage.",
      );
    }
    const query = parsed.positionals[0];
    if (query === undefined) {
      throw new StoreError("invalid_query", "A search query is required.");
    }
    const stores = parseStores(parsed.values.stores);
    const options = {
      limit: integerOption(parsed.values.limit, "--limit"),
      concurrency: integerOption(parsed.values.concurrency, "--concurrency"),
      timeoutMs: integerOption(parsed.values["timeout-ms"], "--timeout-ms"),
    };
    const adapters = (dependencies.createAdapters ?? createAdapters)(
      stores,
      dependencies.environment ?? process.env,
    );
    const result = await searchStores(adapters, query, options);
    stdout(JSON.stringify(result, null, 2));
    if (!result.complete) {
      stderr("Some stores failed. See each store's error in the JSON result.");
      return 1;
    }
    return 0;
  } catch (error) {
    stderr(
      error instanceof StoreError
        ? error.message
        : "Shopping search failed unexpectedly; no results were assumed.",
    );
    return 2;
  }
}

if (import.meta.main) {
  process.exitCode = await runCli(process.argv.slice(2));
}
