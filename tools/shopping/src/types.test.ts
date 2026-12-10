import { expect, test } from "bun:test";
import { toAgorot } from "./types.ts";

test.each([
  ["5.90", 590],
  [0, 0],
  [4.7, 470],
  ["0.01", 1],
  [null, null],
  ["", null],
  [-1, null],
  ["1.234", null],
  ["Infinity", null],
  ["₪5", null],
  ["9007199254740991", null],
])("retailer price %p converts to integer agorot %p", (value, expected) => {
  expect(toAgorot(value)).toBe(expected);
});
