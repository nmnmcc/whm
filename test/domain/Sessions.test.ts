import { assert, describe, it } from "@effect/vitest";
import { Array, String } from "effect";

import { type Device, deviceOf, hasCommandKey, System } from "#domain/Sessions";

const cases: ReadonlyArray<readonly [string, Device]> = [
  [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
    { browser: "Chrome", system: "Windows" },
  ],
  [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
    { browser: "Edge", system: "Windows" },
  ],
  ["Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", { browser: "Firefox", system: "Linux" }],
  [
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15",
    { browser: "Safari", system: "macOS" },
  ],
  [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1",
    { browser: "Chrome", system: "iOS" },
  ],
  [
    "Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36",
    { browser: "Samsung Internet", system: "Android" },
  ],
  ["curl/8.17.0", { browser: null, system: null }],
  ["", { browser: null, system: null }],
];

describe("A device", () => {
  it("is known by what a browser says of itself", () => {
    Array.forEach(cases, ([text, device]) => assert.deepStrictEqual(deviceOf(text), device, text));
  });

  it("has the key ⌘ only if Apple made it", () => {
    assert.deepStrictEqual(Array.filter(System.literals, hasCommandKey), ["iOS", "macOS"]);
    assert.isFalse(hasCommandKey(null));
  });

  it("is not looked for at the end of a text without an end", () => {
    assert.deepStrictEqual(deviceOf(`${String.repeat(100_000)(" ")}Firefox/146.0`), { browser: null, system: null });
  });
});
