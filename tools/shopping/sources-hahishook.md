# Hahishook public search provenance

Inspected on 2026-12-10; implementation is independent TypeScript, not copied
Python. Upstream scripts were read, never executed.

- Repository: <https://github.com/nir-mo/hahishook-shopping>
- Exact inspected commit: `fbe52f3f0af072f403d0b2517f41f1b19f22811c`.
- Inspected files at that commit:
  [scripts/search.py](https://github.com/nir-mo/hahishook-shopping/blob/fbe52f3f0af072f403d0b2517f41f1b19f22811c/scripts/search.py),
  [README.md](https://github.com/nir-mo/hahishook-shopping/blob/fbe52f3f0af072f403d0b2517f41f1b19f22811c/README.md),
  and [LICENSE](https://github.com/nir-mo/hahishook-shopping/blob/fbe52f3f0af072f403d0b2517f41f1b19f22811c/LICENSE).
  Verified MIT, copyright (c) 2026 Nir Moshe. No upstream implementation,
  fixtures, credentials, or customer data were copied.
- The search script documents unauthenticated GET requests to
  `https://hahishook.com/wp-json/wc/store/v1/products` with `search` and
  `per_page`, returning an array and integer-string prices interpreted using
  `prices.currency_minor_unit`. Its default currency precision is not adopted:
  this adapter requires explicit precision and `currency_code: "ILS"`.
- Upstream also documents account login, persisted cookies and actual account
  cart additions/removals (not a local draft). Those capabilities and scripts
  are out of scope and were not used.
- Official [Store API documentation](https://developer.woocommerce.com/docs/apis/store-api/)
  confirms the unauthenticated API, JSON responses and `/wp-json/wc/store/v1`
  namespace. Official [Products API documentation](https://developer.woocommerce.com/docs/apis/store-api/resources-endpoints/products/)
  confirms public product collections, `search`, `prices`, `permalink`,
  `is_in_stock`, and currency minor-unit amounts. No management API keys,
  cookies, cart tokens or nonces are needed for this product search.

## Live verification

An initial tiny unauthenticated, read-only request was made on 2026-12-10:
`GET https://hahishook.com/wp-json/wc/store/v1/products?search=%D7%97%D7%9C%D7%91&per_page=1`.
It returned HTTP 200, `application/json; charset=UTF-8`, and a one-element
array with integer `id`, Hebrew string `name`, an HTTPS `hahishook.com`
product `permalink`, `prices.currency_code: "ILS"`,
`prices.currency_minor_unit: 2`, integer-string `prices.price`,
`prices.price_range: null`, and boolean `is_in_stock: true`.
`attributes` was empty and `global_unique_id` was null. A numeric-looking
`sku` and analytics identifier were present, but neither proves a barcode;
neither is mapped. No session or access restriction bypass was used.
A later integrated CLI smoke check repeated the same one-product public search
and also returned a successfully normalized product without credentials.

This confirms the endpoint and one response shape, not complete catalog
coverage, price freshness, delivery eligibility or checkout totals. The normal
test suite is fully offline and uses handmade fixtures, not a captured response.

## Adapter behavior and configuration

`HahishookAdapter` implements `StoreAdapter`. Its optional constructor object
accepts `{ http?: HttpClient, now?: () => Date, storeId?: string }`.
Supplying `storeId` is rejected: this public search cannot select a branch or
fulfillment region and must not label prices as though it had. There are no
required environment variables or credentials.

- One GET per search, using shared query/limit validation, URL encoding and
  cancellation signal forwarding. The default transport restricts requests to
  `https://hahishook.com`; credentials are omitted. No login, cart or checkout
  methods exist. Avoid repeated searches; bulk catalog work is not supported.
- Product URLs must be absolute HTTPS URLs on the verified exact origin with
  no username/password. Missing URLs remain null; unsafe URLs fail validation.
- Currency and precision are mandatory. Supported precision is integer 0–20;
  nonnegative integer-string minor amounts are converted exactly with integer
  arithmetic. Fractional agorot, overflow, negative or decimal minor amounts,
  invalid precision and currencies other than ILS fail explicitly.
- Missing/empty published amounts remain null and produce warnings, never zero.
  A variable product's price range also remains null with a warning instead of
  claiming the range minimum is a single-package quote.
- Stock maps only explicit boolean true/false; missing/null means unknown.
  Missing core fields and incompatible field types are errors, not empty results.
- Barcode and package size remain null: no reliable populated structured fields
  were verified. Product names and SKUs are not parsed for guessed quantities.
  Promotion/checkout conditions are unverified (`priceKind: "unknown"`).
  Observation time is the local fetch observation, not a source modification time.

From `tools\shopping`, run `bun test .\src\adapters\hahishook.test.ts`.
Validated with Bun 1.3.8; type checking and formatting use the shared package
scripts/toolchain. Tests cover query encoding, limits/cancellation, stock,
exact money precision, unsafe links, missing prices, schema drift and errors.
