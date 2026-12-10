# Osher Ad: local price-transparency search

## Configuration and scope

```ts
import { OsherAdAdapter } from "./src/adapters/osher-ad.ts";

const adapter = new OsherAdAdapter({
  snapshotPath: ".\\feeds\\PriceFull-example.xml.gz",
  storeId: "014",
});
const result = await adapter.search("חלב", { limit: 10 });
```

Supply **one legally obtained official Osher Ad PriceFull snapshot and its
branch**, not an incremental `Price` file, promotion file, merged catalog, or
arbitrary JSON. Both `snapshotPath` and numeric `storeId` are required.
`StoreId` must match the XML (zero padding is equivalent); the returned branch
retains the source spelling. No account, token, automatic feed download,
session login, cart, checkout, or order submission is implemented.

Constructor shape:
`{ snapshotPath?: string; storeId?: string; now?: () => Date;
readSnapshot?: (path: string, signal?: AbortSignal) => Promise<Uint8Array> }`.
`readSnapshot` is an optional offline testing/I/O seam returning the **raw file
bytes**, compressed or plain; it does not bypass parsing or size limits.
`now` supplies local observation time; source update time is a separate field.
Ordinary files use `Bun.file` and bounded streaming reads.

## Interpretation and boundaries

- Accepts UTF-8 `<Root>` XML with `ChainId`, `StoreId`, and `<Items><Item>…`,
  including empty Items. Validates optional Items `Count`. Checks ChainId
  **7290103152017**; branch metadata is not cryptographic proof of provenance.
  XML does not distinguish PriceFull from otherwise identical incremental
  Price documents: obtaining the correct complete file is the caller's duty.
- Searches product names and item codes locally (Hebrew and multiple query
  words supported). All entries are validated before results are returned,
  even entries beyond the requested limit.
- `ItemCode` stays a string, preserving leading zeros. `ItemType=1` identifies
  barcoded items; unknown/internal item types do not acquire a made-up barcode.
  `ItemName` and `ItemPrice` are required. Prices are regular published branch
  prices in ILS, not unit-price-derived estimates or evaluated promotions.
  Integer agorot conversion uses shared `toAgorot`; additional decimal places
  are accepted only when they are trailing zeros beyond two decimal places.
  Fractional agorot, missing or malformed prices fail explicitly.
- `availability` is always `unknown`, including when `ItemStatus` is present.
  `packageSize` is deliberately `null`: `UnitQty`, `Quantity`,
  `UnitOfMeasure`, and `UnitOfMeasurePrice` are not sufficient here to establish
  consistent fixed-package semantics, especially for `bIsWeighted=1`.
  The latter is disclosed in `priceNote`. No product URL is invented.
- An available `PriceUpdateDate` is preserved verbatim as `sourceUpdatedAt` and in
  `priceNote`; it is a **last price-change timestamp**, not download time.
  No timezone is invented for local timestamps. `observedAt` always records the
  local observation time; missing source dates remain `null` with explicit
  unknown-freshness warnings. Malformed supplied dates are errors. No download
  time is fabricated.
- Every result warns that this is a local price-transparency snapshot, **not an
  online checkout price or proof of stock**, and excludes promotion evaluation,
  delivery eligibility and fees. A new copy of an old file is still old data.
- Raw files are bounded to 16 MiB; decompressed XML to 64 MiB using streaming
  gzip decompression. Corrupt gzip, invalid UTF-8, malformed/changed schema,
  wrong chain/branch, DTD/entity declarations, and unknown entity references
  fail as `StoreError("invalid_response", …)`. Standard XML character escapes
  remain supported; no external resources are fetched. Parser nesting is
  bounded to 32. Missing configuration/file is `configuration_required`.

## Inspected references and rights

Inspected on 2026-12-10; public pages are evidence, not copied implementation:

1. [Osher Ad official website](https://osherad.co.il/) confirms the retailer's
   identity and physical store context. No verified online ordering API was
   established. The guessed `prices.osherad.co.il` hostname did not resolve;
   it is **not** advertised here as a working download endpoint.
2. [Public Published Prices portal](https://url.publishedprices.co.il/) redirects
   to `/login`, identifying itself as NCR's public published-prices server.
   The login page was inspected read-only; no session/login or feed download
   was attempted. Obtain a permitted snapshot through the publisher's supported
   public process, respecting its access rules.
3. [Netunim's Osher Ad transparency summary](https://www.netunim.co.il/kesef/mechirei-mazon/reshet/osher-ad)
   independently identifies the published chain code `7290103152017`, branch
   prices in shekels, and differences from checkout prices. Only factual
   identification was used, not its product database.
4. [OpenIsraeliSupermarkets/israeli-supermarket-scarpers](https://github.com/OpenIsraeliSupermarkets/israeli-supermarket-scarpers)
   at commit `db1ab83a633f5179220a5ffe7f7d9f3964d1e98a`:
   inspected `LICENSE.txt` and `il_supermarket_scarper/scrappers/osherad.py`.
   The retailer declaration corroborates `7290103152017` and the public
   published-prices hosting family. Its **custom noncommercial license is not
   treated as permissive**. No code, fixtures, downloads, or algorithms were
   copied, translated, or adapted.
5. [Public supermarket output-field reference](https://apify.com/swerve/supermarket-prices/output-schema)
   documents ItemType/internal versus barcoded items, Quantity/UnitQty,
   price currency ILS, price-update dates and branch-specific transparency
   data. No actor was run, no paid API accessed, and no dataset copied.
   [Kimonaim field descriptions](https://www.kaggle.com/datasets/arielpazsawicki/kimonaim)
   likewise describe ItemPrice as NIS and PriceUpdateDate as last price change.
6. [mistralnet/pricetop](https://github.com/mistralnet/pricetop) at
   `4070150a07a795120a6231c957f760c3f36737f6`:
   inspected `.agents/skills/israeli-grocery-price-intelligence/references/chain-feeds.md`
   for public field names/schema context. No license was declared in repository
   metadata; **no reuse permission assumed and no code/fixture copied**.
   Its Osher Ad hostname was not live and is not relied on.
7. The [government regulations reference](https://www.gov.il/he/pages/cpfta_prices_regulations)
   returned HTTP 403; no bypass was attempted and its contents were not verified.
   [Official Bun file-I/O documentation](https://bun.com/docs/runtime/file-io)
   was used for local file API behavior.

The adapter and synthetic fixture strings are independently implemented.
Public field names and factual protocol identifiers are used, not upstream
creative code or product datasets. Publisher data rights/access conditions still
apply to any snapshot a caller supplies; this tool grants no additional rights.

## Verification

From `tools\shopping`, using Bun 1.3.8:

```powershell
bun test .\src\adapters\osher-ad.test.ts
bun run typecheck
```

Tests are offline with synthetic official-shaped XML, injected file bytes/time,
and one self-cleaning local-file case. They cover plain/gzip files, bounds and
corruption, malformed XML/DTD/XXE, chain/branch validation, missing configuration,
empty Items, prices, leading-zero identifiers, source dates, Hebrew search,
limits and cancellation. **No live official PriceFull snapshot was downloaded
or searched**; these tests establish parser behavior, not current live feed
availability, file authenticity, price freshness or an online shopping service.
