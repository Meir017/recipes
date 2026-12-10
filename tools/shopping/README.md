# Shopping tools

Read-only Bun/TypeScript product search through a shared `StoreAdapter` interface.
This package is independent of the recipe pages: viewing, printing and publishing
recipes still require no installation, server or build step.

## Run

Use Bun 1.3.8 (the tested version), then from the repository root in PowerShell:

```powershell
Set-Location tools\shopping
bun install --frozen-lockfile
bun run search --help
bun run search "אורז" --stores hahishook --limit 5
```

Omit `--stores` to search all six stores. Results are grouped by store; they are
**not** ranked as equivalent products or a cheapest basket. Default concurrency
is three stores, with a 20-second deadline per store and 15-second HTTP requests.
Use `--concurrency` and `--timeout-ms` to change those bounds.

The CLI writes JSON to stdout and diagnostics to stderr. Exit codes:

- `0`: every selected store completed its search, including valid no-match results.
- `1`: one or more stores failed; successful stores' results are still included.
- `2`: invalid command arguments or configuration before searching.

A missing branch, blocked request or changed API appears as that store's
`status: "error"` with a machine-readable error code, not an empty product list.
`complete: true` means every search succeeded, **not** that all ingredients are
available or that a catalog, shopping basket or checkout total is complete.

## Stores and configuration

| Store ID        | Source                                     | Configuration / current boundary                                                                     |
| --------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `hahishook`     | Public WooCommerce Store API               | No account or branch configuration; delivery location is unconfirmed.                                |
| `shufersal`     | Public online catalog                      | No branch selection supported; do not set `SHUFERSAL_STORE_ID`.                                      |
| `rami-levy`     | Public branch catalog                      | Set `RAMI_LEVY_STORE_ID`; live access returned HTTP 403 in this environment.                         |
| `tiv-taam`      | Public Prutah branch catalog               | Set `TIV_TAAM_STORE_ID` to the intended Prutah branch ID.                                            |
| `keshet-teamim` | Documented Prutah branch catalog           | Set `KESHET_TEAMIM_STORE_ID`; live access returned HTTP 403 during research. No bypass is attempted. |
| `osher-ad`      | Local official price-transparency XML/gzip | Set `OSHER_AD_SNAPSHOT` and matching `OSHER_AD_STORE_ID`; not an online ordering or stock service.   |

Branch IDs are retailer-specific; a physical store number, Prutah branch ID and
online fulfillment location are not interchangeable. No convenient example
branch is silently selected. Choose the intended branch through the retailer's
ordinary supported shopping interface or published branch metadata.

Set configuration in PowerShell, or copy `.env.example` to an ignored `.env`
and fill in only the values you need. Bun loads `.env` automatically:

```powershell
$env:RAMI_LEVY_STORE_ID = Read-Host "Intended Rami Levy catalog branch ID"
bun run search "חלב" --stores hahishook,rami-levy
```

For Osher Ad, supply a legally obtained complete official **PriceFull** snapshot
for one branch, not an incremental Price file. The adapter checks the chain,
branch, schema and file limits, but XML metadata alone cannot prove authenticity
or distinguish a complete snapshot from an otherwise identical incremental file.
No feeds are downloaded automatically. Raw XML/gzip files are ignored by Git.

Live public reads established Shufersal, Hahishook and Tiv Taam response shapes
during development. Rami Levy and Keshet Teamim returned HTTP 403; the tool
reports `access_blocked` without attempting a workaround. Other stores may also
require changed APIs or return unsupported shapes over time. Offline tests do
not establish current live access.
See the source notes for exact evidence, dates and limitations:
[Hahishook](sources-hahishook.md),
[Shufersal / Rami Levy](sources-shufersal-rami.md),
[Tiv Taam / Keshet](sources-prutah.md), and
[Osher Ad](sources-osher-ad.md).

## Library entrypoint and contract

Import `src\index.ts` from another Bun tool. Imports do not make requests.

```ts
import { createAdapters, searchStores } from "./src/index.ts";

const result = await searchStores(
  createAdapters(["hahishook", "rami-levy"], process.env),
  "אורז",
  { limit: 5, concurrency: 2 },
);
console.log(JSON.stringify(result, null, 2));
```

Each adapter implements `search(query, { limit?, signal? })`, returning normalized
`ProductOffer` records and warnings. Constructors accept injected HTTP clients
and clocks; Osher Ad accepts an injected snapshot reader. This permits testing
without live retailers or accounts.

- Money is integer ILS agorot; missing/unrepresentable prices are `null`, never
  zero. Explicit published zero prices remain zero.
- `priceBasis: "package"` identifies a fixed sold item/package; `"unknown"`
  must not be interpreted as a full-package price. Weighted prices may lack a
  verified basis. `priceKind` and `priceNote` disclose price limitations.
- Package sizes use verified grams, milliliters or item counts; unknowns are
  `null`. Product SKU/internal IDs are not assumed to be global barcodes.
- `storeId` is the actual selected/source branch, or `null` when no branch
  selection occurred. A price listing is not proof of stock or delivery.
- `observedAt` is the observation timestamp. `sourceUpdatedAt` preserves a source
  update timestamp when supplied, otherwise `null`; source timestamps without
  timezone information remain unaltered rather than acquiring a guessed timezone.

This is a product-search foundation. It does **not** match recipe quantities,
infer equivalent substitutes, evaluate promotions or delivery fees, calculate
recipe/basket totals, manage accounts, mutate carts or submit orders. A future
comparison layer must resolve package units, branch context, stale/missing data
and dietary requirements before claiming a cheapest option.

## Develop

```powershell
bun test
bun run typecheck
bun run format:check
```

Tests use synthetic fixtures/injected transports and run offline without retailer
credentials. Live calls are not part of the test suite. A local Osher file test
cleans up its own temporary directory. Never commit session data or raw account
responses, and do not bypass access restrictions.

To add a store, implement `StoreAdapter`, add source/license/protocol evidence and
focused offline tests, then register its ID, factory and explicit configuration
in `types.ts` and `registry.ts`. Preserve per-store failures in the aggregator.
Keep retailer HTTP/parsing in its adapter; shared transport and comparison logic
belong outside store-specific modules. Follow the `bun-js` skill.
