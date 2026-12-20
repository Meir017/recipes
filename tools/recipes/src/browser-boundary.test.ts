import { expect, test } from "bun:test";
import { validateBrowserBoundary } from "./browser-boundary.ts";

const page = (script = "", kind: "recipe" | "index" = "recipe") =>
  `<html><head><script type="application/json" id="${kind}-data">{"note":"JSON.parse recipe-data ${"x".repeat(5000)}"}</script></head><body>${script}</body></html>`;

test("ignores authoring JSON and markup-looking text in comments and scripts", () => {
  expect(() =>
    validateBrowserBoundary(
      page(
        `<!-- <button onclick="bad()"> --><script type="module">const example = '<button onclick="example()">';</script>`,
      ),
      "recipe",
      "fixture",
    ),
  ).not.toThrow();
});

const regressions: [string, string][] = [
  ['<button OnClick="print()">Print</button>', "inline event handlers"],
  ['<a href=" javascript:print()">Print</a>', "javascript: links"],
  ["<SCRIPT SRC=app.js></SCRIPT>", "standalone HTML"],
  ['<link rel="alternate stylesheet" href="app.css">', "standalone HTML"],
  ["<astro-island></astro-island>", "standalone HTML"],
  ['<script type="importmap">{}</script>', "unsupported executable script"],
  [
    "<script>document.getElementById('recipe-data')</script>",
    "must not read recipe-data",
  ],
  ["<script>JSON.parse('{}')</script>", "must not read recipe-data"],
  ["<script></script>".repeat(5), "script count"],
  [`<script>${"x".repeat(4154)}</script>`, "script bytes"],
  [`<script>${"א".repeat(2077)}</script>`, "script bytes"],
];
for (const [markup, error] of regressions) {
  test(`rejects a generated runtime regression: ${error}`, () => {
    expect(() =>
      validateBrowserBoundary(page(markup), "recipe", "fixture"),
    ).toThrow(error);
  });
}

test("requires exactly one matching authoring JSON block", () => {
  for (const html of [
    "<html></html>",
    page("", "index"),
    page('<script type="application/json" id="extra">{}</script>'),
  ])
    expect(() => validateBrowserBoundary(html, "recipe", "fixture")).toThrow(
      "fixture: expected exactly one recipe-data JSON block",
    );
});

test("counts all executable scripts together and keeps catalog limits separate", () => {
  expect(() =>
    validateBrowserBoundary(
      page(
        `<script>${"x".repeat(2000)}</script><script type="module">${"x".repeat(2153)}</script>${"<script></script>".repeat(2)}`,
      ),
      "recipe",
      "fixture",
    ),
  ).not.toThrow();
  expect(() =>
    validateBrowserBoundary(
      page(
        `<script>${"x".repeat(2000)}</script><script>${"x".repeat(2154)}</script>`,
      ),
      "recipe",
      "fixture",
    ),
  ).toThrow("script bytes");
  expect(() =>
    validateBrowserBoundary(
      page(`<script>${"x".repeat(4000)}</script>`, "index"),
      "index",
      "catalog",
    ),
  ).not.toThrow();
  for (const text of [
    "JSON.parse('{}')",
    "document.getElementById('index-data')",
  ])
    expect(() =>
      validateBrowserBoundary(
        page(`<script>${text}</script>`, "index"),
        "index",
        "catalog",
      ),
    ).toThrow("index scripts must not read index-data or parse JSON");
  expect(() =>
    validateBrowserBoundary(
      page("<script></script>".repeat(4), "index"),
      "index",
      "catalog",
    ),
  ).toThrow("script count");
  expect(() =>
    validateBrowserBoundary(
      page(`<script>${"x".repeat(5316)}</script>`, "index"),
      "index",
      "catalog",
    ),
  ).toThrow("script bytes");
});
