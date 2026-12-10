import { HahishookAdapter } from "./adapters/hahishook.ts";
import { KeshetTeamimAdapter } from "./adapters/keshet-teamim.ts";
import { OsherAdAdapter } from "./adapters/osher-ad.ts";
import { RamiLevyAdapter } from "./adapters/rami-levy.ts";
import { ShufersalAdapter } from "./adapters/shufersal.ts";
import { TivTaamAdapter } from "./adapters/tiv-taam.ts";
import {
  STORE_IDS,
  StoreError,
  type StoreAdapter,
  type StoreId,
} from "./types.ts";

export type Environment = Readonly<Record<string, string | undefined>>;

export function parseStores(value?: string): StoreId[] {
  if (value === undefined) return [...STORE_IDS];
  const selected = value.split(",").map((id) => id.trim());
  if (
    selected.length === 0 ||
    selected.some((id) => !STORE_IDS.some((store) => store === id)) ||
    new Set(selected).size !== selected.length
  ) {
    throw new StoreError(
      "invalid_query",
      `Select distinct stores from: ${STORE_IDS.join(", ")}.`,
    );
  }
  return selected.map((id) => {
    const store = STORE_IDS.find((candidate) => candidate === id);
    if (!store) throw new StoreError("invalid_query", "Unknown store.");
    return store;
  });
}

export function createAdapters(
  stores: readonly StoreId[] = STORE_IDS,
  environment: Environment = process.env,
): StoreAdapter[] {
  function instantiate(store: StoreId): StoreAdapter {
    switch (store) {
      case "shufersal":
        return new ShufersalAdapter({
          storeId: environment.SHUFERSAL_STORE_ID,
        });
      case "rami-levy":
        return new RamiLevyAdapter({
          storeId: environment.RAMI_LEVY_STORE_ID,
        });
      case "hahishook":
        return new HahishookAdapter();
      case "tiv-taam":
        return new TivTaamAdapter({
          storeId: environment.TIV_TAAM_STORE_ID,
        });
      case "keshet-teamim":
        return new KeshetTeamimAdapter({
          storeId: environment.KESHET_TEAMIM_STORE_ID,
        });
      case "osher-ad":
        return new OsherAdAdapter({
          snapshotPath: environment.OSHER_AD_SNAPSHOT,
          storeId: environment.OSHER_AD_STORE_ID,
        });
    }
  }
  return stores.map(
    (store): StoreAdapter => ({
      id: store,
      async search(query, options) {
        return instantiate(store).search(query, options);
      },
    }),
  );
}
