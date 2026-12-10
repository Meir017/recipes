import { expect, test } from "bun:test";
import { createHttpClient } from "./http.ts";

const url = new URL("https://store.example/products");

test("HTTP JSON transport sets headers, disallows redirects and preserves Hebrew URLs", async () => {
  const client = createHttpClient({
    allowedOrigins: [url.origin],
    fetch: async (target, init) => {
      expect(target.searchParams.get("q")).toBe("אורז");
      expect(new Headers(init.headers).get("accept")).toBe("application/json");
      expect(init.redirect).toBe("error");
      expect(init.signal).toBeInstanceOf(AbortSignal);
      return Response.json({ items: [] });
    },
  });
  const target = new URL(url);
  target.searchParams.set("q", "אורז");
  expect(await client.requestJson(target)).toEqual({ items: [] });
});

test.each([
  [401, "auth_required"],
  [403, "access_blocked"],
  [429, "rate_limited"],
  [503, "http_error"],
])("HTTP %s is an explicit %s failure", async (status, code) => {
  const client = createHttpClient({
    fetch: async () => new Response("private response", { status }),
  });
  await expect(client.requestJson(url)).rejects.toMatchObject({ code });
});

test.each([
  ["<html>login</html>", "text/html"],
  ["not json", "application/json"],
])(
  "HTTP rejects challenge HTML or malformed JSON",
  async (body, contentType) => {
    const client = createHttpClient({
      fetch: async () =>
        new Response(body, { headers: { "content-type": contentType } }),
    });
    await expect(client.requestJson(url)).rejects.toMatchObject({
      code: "invalid_response",
    });
  },
);

test("HTTP bounds streamed bodies even without Content-Length", async () => {
  let cancelled = false;
  const client = createHttpClient({
    maxResponseBytes: 4,
    fetch: async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"large":true}'));
          },
          cancel() {
            cancelled = true;
          },
        }),
        { headers: { "content-type": "application/json" } },
      ),
  });
  await expect(client.requestJson(url)).rejects.toMatchObject({
    code: "invalid_response",
  });
  expect(cancelled).toBe(true);
});

test("HTTP rejects an unsafe or unapproved destination before sending", async () => {
  let requests = 0;
  const client = createHttpClient({
    allowedOrigins: [url.origin],
    fetch: async () => {
      requests++;
      return Response.json([]);
    },
  });
  for (const target of [
    "http://store.example/products",
    "https://other.example/products",
    "https://user:password@store.example/products",
  ]) {
    await expect(client.requestJson(new URL(target))).rejects.toMatchObject({
      code: "configuration_required",
    });
  }
  expect(requests).toBe(0);
});

test("HTTP distinguishes cancellation from timeout and sanitizes unexpected errors", async () => {
  const fetchUntilAborted = (_url: URL, init: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init.signal;
      signal?.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
      if (signal?.aborted) reject(signal.reason);
    });
  const controller = new AbortController();
  controller.abort();
  await expect(
    createHttpClient({ fetch: fetchUntilAborted }).requestJson(url, {
      signal: controller.signal,
    }),
  ).rejects.toMatchObject({ code: "cancelled" });
  await expect(
    createHttpClient({
      fetch: fetchUntilAborted,
      timeoutMs: 5,
    }).requestJson(url),
  ).rejects.toMatchObject({ code: "timeout" });
  await expect(
    createHttpClient({
      fetch: async () => {
        throw new Error("private authorization value");
      },
    }).requestJson(url),
  ).rejects.toThrow(
    "Store request failed; check connectivity and permitted store access.",
  );
});
