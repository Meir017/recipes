# Prutah: Tiv Taam and Keshet Teamim

## Provenance and scope

- Inspected 2026-12-10:
  <https://github.com/aloncarmel/supermeskill/tree/435fb04bd4d27b63ba796a884022734e542b651d>.
- Exact commit: `435fb04bd4d27b63ba796a884022734e542b651d`.
- Read `SKILL.md` (Keshet Teamim search and vendor API reference, Tiv Taam
  reference), repository tree, and `LICENSE`. The repository contains no
  separate search implementation or raw fixture files.
- License: MIT, copyright (c) 2026 Alon Carmel:
  <https://github.com/aloncarmel/supermeskill/blob/435fb04bd4d27b63ba796a884022734e542b651d/LICENSE>.
  Implementation is independent; upstream scripts/instructions were not run
  or copied. Upstream describes account login and live cart/list mutations;
  none are implemented or requested here.

## Verified requests and responses

Both use this documented read-only GET pattern on their own official origin:

```text
/v2/retailers/{retailerId}/branches/{storeId}/products
?appId=4&query={URL-encoded query}&size={limit}&from=0&isSearch=true
&languageId=1&filters={URL-encoded JSON below}
```

```json
{
  "must": {
    "exists": ["family.id", "family.categoriesPaths.id", "branch.regularPrice"],
    "term": { "branch.isActive": true, "branch.isVisible": true }
  },
  "mustNot": { "term": { "branch.regularPrice": 0 } }
}
```

### Tiv Taam: live public search verified

- Origin: `https://www.tivtaam.co.il`; retailer ID `1062`.
- A plain GET on 2026-12-10 with `query=חלב`, `size=1`, and the filters above,
  using documented example branch `924`, returned HTTP **200**,
  `application/json; charset=utf-8`, without Authorization, cookies, account,
  or user ID. Branch `924` is an observed example, not a configured default.
- Sanitized, selected response fields (not a raw fixture):

```json
{
  "total": 750,
  "products": [
    {
      "id": 1530306,
      "retailerId": 1062,
      "localName": "חלב דל שומן בקרטון",
      "weight": 1,
      "unitOfMeasure": {
        "id": 6,
        "defaultName": "ליטר",
        "names": { "2": "Liter" }
      },
      "isWeighable": false,
      "numberOfItems": 1,
      "branch": {
        "id": 924,
        "regularPrice": 6.92,
        "isActive": true,
        "isVisible": true,
        "isOutOfStock": false
      }
    }
  ]
}
```

- Further filtered `size=2` public queries verified `gram` with `weight=220`
  (product `19332369`), `Kilogram` with `weight=1` (product `1541809`),
  and a weighable item (`14048210`) with no verified package size.
  Returned `branch.salePrice` can have floating precision noise
  (`109.00000000000001`) and `branch.specials` contains conditions; neither
  is substituted for a regular full-package price.
- Without the documented filters, inactive/hidden products were returned;
  retain the filters rather than treating an unfiltered response as eligible.
- The official homepage links its public retailer configuration at
  `https://htmlcache.blob.core.windows.net/html-production-env/r-1062/desktop/multi-true/data.js`
  (observed cache parameter `c=1796927553893`). A text-only inspection, without
  executing this script, verified `"currencyCode":"ILS"`,
  `"currencySymbol":"₪"`, and `"currencyMinorUnit":0.01`.
  The search envelope itself does not carry currency.

### Keshet Teamim: endpoint documented, live access blocked

- Origin: `https://www.keshet-teamim.co.il`; retailer ID `1219`.
- Upstream explicitly documents the same endpoint, parameters, product fields
  and Prutah platform; its example branch is `2585`, not an application default.
- Both the official homepage and documented search (`query=חלב`, `size=1`,
  example branch `2585`) returned HTTP **403** on 2026-12-10.
  Search returned `text/html; charset=UTF-8` with title `Just a moment...`
  and the message `Enable JavaScript and cookies to continue`.
- No challenge solving, alternate host, account login, browser-session
  extraction, token request, or access-control workaround was attempted.
  A successful Keshet JSON response has **not** been observed. Its offline
  tests exercise the shared, live-verified Tiv Taam Prutah shape, not an
  asserted successful Keshet live integration. ILS is the shared Israeli
  storefront convention; independent Keshet currency configuration has not
  been retrieved because the official site is blocked.
- The adapter attempts only the documented GET and propagates HTTP 403 as
  `StoreError("access_blocked", ...)`; HTTP 401 remains `auth_required`.
  Do not advertise Keshet as currently live-accessible. A lawful alternative
  is an independently verified official public price-transparency feed for
  the chosen branch, with `source: "price-transparency"`, feed timestamps and
  the usual limitations of non-checkout data, rather than bypassing this block.

## Configuration and normalization

- Exports: `TivTaamAdapter` from `src\adapters\tiv-taam.ts`,
  `KeshetTeamimAdapter` from `src\adapters\keshet-teamim.ts`.
- Both constructors accept `{ http?: HttpClient, now?: () => Date,
storeId?: string }`. `storeId` is the intended numeric Prutah branch ID,
  mandatory at search time; missing/invalid values produce
  `configuration_required` before any HTTP request. No branch is guessed.
  Registry configuration should pass the corresponding store-specific branch.
- No token, site ID, user ID or credentials are required/configured. Upstream
  says Bearer authentication is required, but verified public Tiv Taam search
  disproves that requirement for its catalog. A Keshet 403 does not prove a
  login requirement.
- Envelopes, IDs, names, branch/retailer context and optional currency
  contradictions are checked as `unknown`. Schema drift is `invalid_response`,
  not successful empty results. Valid `{ "total": 0, "products": [] }` is empty.
- Prices use `toAgorot(branch.regularPrice)`, never `salePrice`. Missing or
  malformed prices remain `null`, not zero. Weighable products have no
  full-package price, so their normalized price/package remain `null`.
- Package size is recognized only for explicitly non-weighable single items
  with positive numeric weight and verified English unit labels `gram`,
  `Kilogram`, or `Liter`. Unknown labels/multipacks remain `null`.
- Stock remains unknown unless `branch.isOutOfStock === true`; a published
  listing/price and `isOutOfStock: false` do not confirm purchasability.
- Observed time is injected/current retrieval time, source is `online`, and
  branch context is preserved. No authoritative barcode or product-page URL
  field was verified; both remain `null`. Untrusted response URLs are not used,
  so no non-official product links can escape normalization.
- No cart, account, login, persistence, or import-time network operations.

## Offline validation

A later integrated CLI smoke check on 2026-12-10 used one `חלב` result and the
documented example branches solely for verification. Tiv Taam again returned
a normalized product; Keshet Teamim again returned `access_blocked` (HTTP 403).
Neither example branch is a configured default.

From `tools\shopping` with Bun 1.3.8:

```powershell
bun test .\src\adapters\prutah.test.ts
bun run typecheck
```

Tests inject transports/time, exercise both origins, encoded Hebrew/special
characters, limits, currency/money validation, package/stock unknowns,
malformed envelopes and branch mismatches, and preserve authentication/access
errors. They require no retailer credentials or live network.
