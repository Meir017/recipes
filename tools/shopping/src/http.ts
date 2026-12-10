import { StoreError } from "./types.ts";

export interface HttpClient {
  requestJson(url: URL, init?: RequestInit): Promise<unknown>;
}

export interface HttpClientOptions {
  fetch?: (url: URL, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  maxResponseBytes?: number;
  allowedOrigins?: readonly string[];
}

export function createHttpClient(options: HttpClientOptions = {}): HttpClient {
  const send = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxBytes = options.maxResponseBytes ?? 5_000_000;
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2_147_483_647 ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1
  ) {
    throw new StoreError(
      "configuration_required",
      "Invalid HTTP client limits.",
    );
  }
  return {
    async requestJson(url, init = {}) {
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        (options.allowedOrigins && !options.allowedOrigins.includes(url.origin))
      ) {
        throw new StoreError(
          "configuration_required",
          "The request destination is not permitted.",
        );
      }
      const deadline = new AbortController();
      const timer = setTimeout(() => deadline.abort(), timeoutMs);
      const timeout = deadline.signal;
      const signal = init.signal
        ? AbortSignal.any([init.signal, timeout])
        : timeout;
      try {
        const headers = new Headers(init.headers);
        if (!headers.has("Accept")) headers.set("Accept", "application/json");
        const response = await send(url, {
          ...init,
          headers,
          redirect: "error",
          signal,
        });
        if (!response.ok) {
          await response.body?.cancel();
          const code =
            response.status === 401
              ? "auth_required"
              : response.status === 403
                ? "access_blocked"
                : response.status === 429
                  ? "rate_limited"
                  : "http_error";
          throw new StoreError(
            code,
            `Store request failed (HTTP ${response.status}).`,
          );
        }
        const mediaType = (response.headers.get("content-type") ?? "")
          .split(";")[0]
          ?.trim()
          .toLowerCase();
        if (mediaType !== "application/json" && !mediaType?.endsWith("+json")) {
          await response.body?.cancel();
          throw new StoreError(
            "invalid_response",
            "Expected JSON; the store may require login or have changed its API.",
          );
        }
        const length = response.headers.get("content-length");
        if (length && Number(length) > maxBytes) {
          await response.body?.cancel();
          throw new StoreError(
            "invalid_response",
            "Store response is too large.",
          );
        }
        if (!response.body) {
          throw new StoreError(
            "invalid_response",
            "Store returned an empty body.",
          );
        }
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > maxBytes) {
              await reader.cancel();
              throw new StoreError(
                "invalid_response",
                "Store response is too large.",
              );
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        try {
          const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
          return value;
        } catch {
          throw new StoreError(
            "invalid_response",
            "Store returned malformed JSON.",
          );
        }
      } catch (error) {
        if (error instanceof StoreError) throw error;
        if (init.signal?.aborted) {
          throw new StoreError("cancelled", "Store request was cancelled.");
        }
        if (timeout.aborted) {
          throw new StoreError("timeout", "Store request timed out.");
        }
        throw new StoreError(
          "network_error",
          "Store request failed; check connectivity and permitted store access.",
        );
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
