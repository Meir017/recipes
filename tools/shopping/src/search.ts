import {
  StoreError,
  validateSearch,
  type ProductOffer,
  type SearchOptions,
  type StoreAdapter,
  type StoreErrorCode,
  type StoreId,
} from "./types.ts";

export type ShopResult =
  | {
      store: StoreId;
      status: "ok";
      products: ProductOffer[];
      warnings: string[];
    }
  | {
      store: StoreId;
      status: "error";
      error: { code: StoreErrorCode; message: string };
    };

export interface MultiStoreResult {
  query: string;
  complete: boolean;
  results: ShopResult[];
}

export interface MultiStoreOptions extends SearchOptions {
  concurrency?: number;
  timeoutMs?: number;
}

async function searchOne(
  adapter: StoreAdapter,
  query: string,
  options: SearchOptions,
  timeoutMs: number,
): Promise<ShopResult> {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([options.signal, deadline.signal])
    : deadline.signal;
  let onAbort: (() => void) | undefined;
  try {
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () =>
        reject(
          new StoreError(
            options.signal?.aborted ? "cancelled" : "timeout",
            options.signal?.aborted
              ? "Search was cancelled."
              : "Store search timed out.",
          ),
        );
      signal.addEventListener("abort", onAbort, { once: true });
      if (signal.aborted) onAbort();
    });
    const result = await Promise.race([
      Promise.resolve().then(() => {
        if (signal.aborted) {
          throw new StoreError(
            options.signal?.aborted ? "cancelled" : "timeout",
            "Store search was aborted before starting.",
          );
        }
        return adapter.search(query, { limit: options.limit, signal });
      }),
      aborted,
    ]);
    if (
      result.store !== adapter.id ||
      result.products.some((product) => product.store !== adapter.id)
    ) {
      throw new StoreError(
        "invalid_response",
        "Adapter returned products for a different store.",
      );
    }
    return {
      store: adapter.id,
      status: "ok",
      products: result.products,
      warnings: result.warnings,
    };
  } catch (error) {
    return {
      store: adapter.id,
      status: "error",
      error:
        error instanceof StoreError
          ? { code: error.code, message: error.message }
          : {
              code: "invalid_response",
              message:
                "Store adapter failed unexpectedly; no results were assumed.",
            },
    };
  } finally {
    clearTimeout(timer);
    if (onAbort) signal.removeEventListener("abort", onAbort);
  }
}

export async function searchStores(
  adapters: readonly StoreAdapter[],
  query: string,
  options: MultiStoreOptions = {},
): Promise<MultiStoreResult> {
  const validated = validateSearch(query, options);
  const concurrency = options.concurrency ?? 3;
  const timeoutMs = options.timeoutMs ?? 20_000;
  if (
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 6 ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2_147_483_647
  ) {
    throw new StoreError(
      "invalid_query",
      "Concurrency must be 1-6 and timeout must be a positive integer in milliseconds.",
    );
  }
  if (
    adapters.length === 0 ||
    new Set(adapters.map((adapter) => adapter.id)).size !== adapters.length
  ) {
    throw new StoreError(
      "configuration_required",
      "Select at least one store, without duplicate store adapters.",
    );
  }
  const results: ShopResult[] = new Array(adapters.length);
  let next = 0;
  async function worker() {
    while (next < adapters.length) {
      const index = next++;
      const adapter = adapters[index];
      if (!adapter) continue;
      results[index] = await searchOne(
        adapter,
        validated.query,
        { limit: validated.limit, signal: options.signal },
        timeoutMs,
      );
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, adapters.length) }, () =>
      worker(),
    ),
  );
  return {
    query: validated.query,
    complete: results.every((result) => result.status === "ok"),
    results,
  };
}
