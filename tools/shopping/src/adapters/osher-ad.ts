import { XMLParser, XMLValidator } from "fast-xml-parser";
import {
  isRecord,
  StoreError,
  toAgorot,
  validateSearch,
  type ProductOffer,
  type SearchOptions,
  type StoreAdapter,
  type StoreSearchResult,
} from "../types.ts";

const CHAIN_ID = "7290103152017";
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_XML_BYTES = 64 * 1024 * 1024;
const WARNING =
  "Local Osher Ad price-transparency snapshot only: not an online checkout price or proof of stock. Promotions, delivery eligibility and fees are not evaluated.";

export interface OsherAdOptions {
  snapshotPath?: string;
  storeId?: string;
  now?: () => Date;
  readSnapshot?: (path: string, signal?: AbortSignal) => Promise<Uint8Array>;
}

function invalid(message: string): never {
  throw new StoreError("invalid_response", `Osher Ad snapshot: ${message}`);
}

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new StoreError("cancelled", "Search was cancelled.");
  }
}

async function collect(
  stream: ReadableStream<Uint8Array>,
  maximum: number,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const onAbort = () => {
    void reader.cancel().catch(() => {});
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    while (true) {
      checkCancelled(signal);
      const { done, value } = await reader.read();
      checkCancelled(signal);
      if (done) break;
      total += value.byteLength;
      if (total > maximum) {
        await reader.cancel();
        invalid("file or decompressed XML exceeds the size limit.");
      }
      chunks.push(value);
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function readFile(
  path: string,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const file = Bun.file(path);
  if (!(await file.exists())) {
    throw new StoreError(
      "configuration_required",
      "Osher Ad requires an existing local PriceFull XML or gzip snapshot.",
    );
  }
  if (file.size > MAX_FILE_BYTES) invalid("file exceeds the 16 MiB limit.");
  return collect(file.stream(), MAX_FILE_BYTES, signal);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function sourceDate(value: unknown): string | null {
  if (value === undefined || value === "") return null;
  const date = text(value);
  const match = date?.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,7})?(?:Z|[+-]\d{2}:\d{2})?)?$/,
  );
  if (!date || !match || !Number.isFinite(Date.parse(date))) {
    invalid("invalid PriceUpdateDate.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() !== month - 1 ||
    calendar.getUTCDate() !== day ||
    Number(match[4] ?? 0) > 23 ||
    Number(match[5] ?? 0) > 59 ||
    Number(match[6] ?? 0) > 59
  ) {
    invalid("invalid PriceUpdateDate.");
  }
  return date;
}

function parseXml(xml: string): Record<string, unknown> {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
    invalid("DTD and entity declarations are not allowed.");
  }
  if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(xml)) {
    invalid("unknown or malformed XML entity reference.");
  }
  if (XMLValidator.validate(xml) !== true) invalid("malformed XML document.");
  const parsed: unknown = new XMLParser({
    parseTagValue: false,
    parseAttributeValue: false,
    ignoreAttributes: false,
    ignoreDeclaration: true,
    processEntities: true,
    maxNestedTags: 32,
    isArray: (_name, path) => path === "Root.Items.Item",
  }).parse(xml);
  if (
    !isRecord(parsed) ||
    Object.keys(parsed).length !== 1 ||
    !isRecord(parsed.Root)
  ) {
    invalid("expected one PriceFull Root element.");
  }
  return parsed.Root;
}

export class OsherAdAdapter implements StoreAdapter {
  readonly id = "osher-ad" as const;
  private readonly config: OsherAdOptions;

  constructor(options: OsherAdOptions = {}) {
    this.config = options;
  }

  async search(
    query: string,
    options: SearchOptions = {},
  ): Promise<StoreSearchResult> {
    const search = validateSearch(query, options);
    const path = this.config.snapshotPath?.trim();
    const branch = this.config.storeId?.trim();
    if (!path || !branch || !/^\d+$/.test(branch)) {
      throw new StoreError(
        "configuration_required",
        "Osher Ad requires snapshotPath and the snapshot's numeric storeId; no online ordering API is configured.",
      );
    }
    try {
      const bytes = await (this.config.readSnapshot ?? readFile)(
        path,
        options.signal,
      );
      checkCancelled(options.signal);
      if (bytes.byteLength > MAX_FILE_BYTES) {
        invalid("file exceeds the 16 MiB limit.");
      }
      const gzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
      let body = bytes;
      if (gzip || /\.gz$/i.test(path)) {
        try {
          body = await collect(
            new Blob([new Uint8Array(bytes)])
              .stream()
              .pipeThrough(new DecompressionStream("gzip")),
            MAX_XML_BYTES,
            options.signal,
          );
        } catch (error) {
          if (error instanceof StoreError) throw error;
          checkCancelled(options.signal);
          invalid("corrupt or unsupported gzip data.");
        }
      }
      if (body.byteLength > MAX_XML_BYTES)
        invalid("XML exceeds the 64 MiB limit.");
      let xml: string;
      try {
        xml = new TextDecoder("utf-8", { fatal: true }).decode(body);
      } catch {
        invalid("expected UTF-8 XML.");
      }
      const root = parseXml(xml);
      if (text(root.ChainId) !== CHAIN_ID) {
        invalid("ChainId is not Osher Ad (7290103152017).");
      }
      const snapshotBranch = text(root.StoreId);
      if (
        !snapshotBranch ||
        !/^\d+$/.test(snapshotBranch) ||
        snapshotBranch.replace(/^0+(?=\d)/, "") !==
          branch.replace(/^0+(?=\d)/, "")
      ) {
        invalid("StoreId is missing or does not match the configured branch.");
      }
      if (!Object.hasOwn(root, "Items")) invalid("missing Items element.");
      const container = root.Items;
      let items: unknown[];
      if (container === "") {
        items = [];
      } else if (isRecord(container)) {
        if (
          Object.keys(container).some(
            (key) => key !== "Item" && key !== "@_Count",
          )
        ) {
          invalid("unexpected Items schema.");
        }
        const entries = container.Item === undefined ? [] : container.Item;
        if (!Array.isArray(entries)) invalid("invalid Item collection.");
        items = entries;
        if (
          container["@_Count"] !== undefined &&
          (typeof container["@_Count"] !== "string" ||
            !/^\d+$/.test(container["@_Count"]) ||
            Number(container["@_Count"]) !== items.length)
        ) {
          invalid("Items Count does not match its entries.");
        }
      } else {
        invalid("invalid Items element.");
      }
      const warnings = [
        WARNING,
        "ChainId and StoreId validate file context, not file authenticity or completeness; supply an official PriceFull snapshot rather than an incremental Price file.",
        "PriceUpdateDate is the source's last price-change timestamp, not the snapshot download time; source timestamps are preserved without assuming a timezone.",
      ];
      const localObservation = (
        this.config.now ?? (() => new Date())
      )().toISOString();
      const products: ProductOffer[] = [];
      let unknownDate = false;
      const terms = search.query.toLocaleLowerCase("he").split(/\s+/);
      for (const item of items) {
        checkCancelled(options.signal);
        if (!isRecord(item)) invalid("invalid Item entry.");
        const id = text(item.ItemCode);
        const name = text(item.ItemName);
        const price = toAgorot(
          text(item.ItemPrice)?.replace(/(\.\d{2})0+$/, "$1"),
        );
        if (!id || !/^\d+$/.test(id) || !name || price === null) {
          invalid(
            "Item requires numeric ItemCode, ItemName and a valid ILS ItemPrice.",
          );
        }
        const date = sourceDate(item.PriceUpdateDate);
        const weighted = text(item.bIsWeighted) === "1";
        const note = [
          "Published branch price; not online checkout or stock confirmation.",
          weighted
            ? "Sold by weight; ItemPrice is not a fixed-package purchase price."
            : "Package size is not inferred from unit-price fields.",
          date
            ? `Source PriceUpdateDate: ${date}.`
            : "Source freshness unknown; observedAt is local file observation only.",
        ].join(" ");
        const haystack = `${name} ${id}`.toLocaleLowerCase("he");
        if (
          products.length < search.limit &&
          terms.every((term) => haystack.includes(term))
        ) {
          unknownDate ||= date === null;
          products.push({
            store: this.id,
            id,
            name,
            barcode: text(item.ItemType) === "1" ? id : null,
            url: null,
            priceAgorot: price,
            currency: "ILS",
            priceBasis: text(item.bIsWeighted) === "0" ? "package" : "unknown",
            priceKind: "regular",
            priceNote: note,
            packageSize: null,
            availability: "unknown",
            observedAt: localObservation,
            sourceUpdatedAt: date,
            source: "price-transparency",
            storeId: snapshotBranch,
          });
        }
      }
      if (unknownDate) {
        warnings.push(
          "Source freshness unknown for some results: observedAt records local observation only, not a source update or download timestamp.",
        );
      }
      return { store: this.id, query: search.query, products, warnings };
    } catch (error) {
      if (error instanceof StoreError) throw error;
      checkCancelled(options.signal);
      throw new StoreError(
        "invalid_response",
        "Osher Ad snapshot could not be read or parsed; provide a valid local UTF-8 PriceFull XML or gzip file.",
      );
    }
  }
}
