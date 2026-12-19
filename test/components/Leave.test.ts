import { assert, describe, it } from "@effect/vitest";

import { within } from "#components/Leave";

describe("Where someone goes after signing in", () => {
  it.each([
    ["/services/1?tab=a#b", "/services/1?tab=a"],
    ["services", "/services"],
    [undefined, "/"],
    ["", "/"],
    ["https://evil.example/", "/"],
    ["//evil.example/", "/"],
    ["/\\evil.example/", "/"],
    ["/.//evil.example/", "/evil.example/"],
    ["/a/..//evil.example/", "/evil.example/"],
    ["/%2e//evil.example/", "/evil.example/"],
    ["\t//evil.example/", "/"],
    ["javascript:alert(1)", "/"],
    ["data:text/html,hi", "/"],
  ])("is on this site: %j", (next, expected) => {
    assert.strictEqual(within(next, "/"), expected);
  });
});
