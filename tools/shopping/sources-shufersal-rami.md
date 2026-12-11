# Shufersal and Rami Levy catalog provenance

Inspected on 2026-12-10:
[eshaham/shufersal-automation](https://github.com/eshaham/shufersal-automation/tree/77ae32ce17460a6199e99fc2aa15cbde40531488),
commit `77ae32ce17460a6199e99fc2aa15cbde40531488`.
GitHub identifies the repository's license as MIT. Inspected
`src/ShufersalCatalog.ts`, `src/shufersalUrls.ts`,
`src/shufersalProducts.ts`, `src/rami-levy/RamiLevyCatalog.ts` and
`src/rami-levy/mappers.ts` for factual protocol evidence. These adapters and
synthetic fixtures are independent implementations, not copied upstream code.
No upstream executable, account login or cart/order operation was run.

## Shufersal

- Official origin `https://www.shufersal.co.il`, catalog path
  `/online/he/search/results`; GET query parameters `q={query}:relevance`,
  `limit` and zero-based `page`.
- Upstream maps the `results` array and `pagination.totalNumberOfResults`;
  product `code`, `name`, `price.value`, `sellingMethod.code`,
  `stock.stockLevelStatus.code` and `unitDescription` establish supported fields.
- The adapter uses the regular `price.value`, not an effective promotional price
  whose eligibility has not been evaluated. Contradictory non-ILS currency is
  rejected. Unknown or invalid amounts remain `null`.
- Fixed package sizes are recognized only from unambiguous unit descriptions.
  Weighted items do not acquire a fictional package; their price basis is unknown.
  Product URLs are accepted only on the official origin. Codes remain internal
  IDs rather than automatically becoming barcodes.
- Catalog paths beginning `/קטגוריות/...` are storefront-relative despite the
  leading slash: prefix `/online/he` when resolving them. A public product-page
  check confirmed the prefixed path returns the matching product heading;
  resolving against the origin root returned a generic page with HTTP 200.
  Preserve paths that already include `/online/` and reject external origins.
- No branch selection or delivery address is established by this public request.
  Supplying `storeId` is rejected rather than attaching a branch label to prices
  from an unselected context.

## Rami Levy

- Official origin `https://www.rami-levy.co.il`, path `/api/catalog`; read-only
  POST JSON `{ q, store, aggs: 0, size, from: 0 }`, with `Locale: he`.
  This POST searches the catalog; it is not a cart mutation.
- An explicit positive numeric `storeId` is required. Upstream's example/default
  branch `331` is protocol evidence, **not** this package's configured default.
- Expected response `{ status: 200, total, data }`; application-level rejection
  statuses and malformed envelopes become explicit failures.
- Supported product fields are `id`, `name`, `barcode`, `price.price`,
  `prop.by_kilo`, `prop.sw_shakil` and `available_in`. Purchase increments are
  not package sizes. Decimal ILS prices use exact agorot conversion, not floating
  rounding. Internal IDs are not used in place of missing barcodes.
- Branch exclusion is unavailable; catalog inclusion does not establish stock.
  No product-page URL is invented from the product ID. Promotions are not applied.

## Verification boundaries

An integrated, unauthenticated smoke check on 2026-12-10 searched `חלב` with a
limit of one result. Shufersal returned a successfully normalized product.
Rami Levy, using the documented example branch `331` only for this check,
returned HTTP 403 and was reported as `access_blocked`. No account, alternate
host, cookie extraction, retry or challenge workaround was used. This example
branch remains unset by default.

Offline tests inject sanitized synthetic catalogs and transport failures to
exercise documented schemas, Hebrew queries, limits, branch requirements,
prices/stock/unknowns and error paths. This establishes adapter behavior, not
retailer endorsement, service availability, complete catalog coverage or checkout
totals. An unauthenticated live call may be rejected by the retailer; the shared
transport reports that failure without login, retries or access-control bypasses.
The package needs no retailer password, cookie, bearer token or customer record.
