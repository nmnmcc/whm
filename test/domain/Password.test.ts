import { assert, describe, it } from "@effect/vitest";

import { strengthOf } from "#domain/Password";

describe("The strength of a password", () => {
  it("grows with its length, and not with what anybody would add", () => {
    assert.strictEqual(strengthOf("aaaaaaaaaaaaaaaaaaaa"), "weak");
    assert.strictEqual(strengthOf("abcdefghijklmnop1234"), "weak");
    assert.strictEqual(strengthOf("summer holiday"), "fair");
    assert.strictEqual(strengthOf("summer holidays in may"), "good");
    assert.strictEqual(strengthOf("correct horse battery staple"), "strong");
    assert.strictEqual(strengthOf("k7#Qz!v9Lp2&"), "good");
  });
});
