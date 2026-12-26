/** What visitors are asked about scripts of other makers, and for how much their answer counts. */
import { assert, describe, it } from "@effect/vitest";

import { countingScript, learntBy, type OwnScript, ownScriptAs, questionOf } from "#domain/Others";

const chat: OwnScript = {
  name: "Chat",
  code: "start()",
  hosts: ["chat.example"],
  asks: true,
  styles: false,
  identifies: false,
};
const asked = (changes: Partial<OwnScript> = {}) => questionOf([ownScriptAs({ ...chat, ...changes })]);

describe("The question about scripts of other makers", () => {
  it("says of each what it learns", () => {
    assert.deepStrictEqual(learntBy(ownScriptAs(chat)), ["visits"]);
    assert.deepStrictEqual(learntBy(ownScriptAs({ ...chat, identifies: true })), ["visits", "person"]);
    const google = countingScript({ _tag: "Google", measurementId: "G-ABC123" }, true);
    assert.deepStrictEqual(learntBy(google), ["visits", "orders"]);
    assert.include(google.hosts, "*.google-analytics.com");
  });

  it("is another one once a script learns more or talks to somebody else, so that an earlier answer does not count", () => {
    assert.notStrictEqual(asked({ identifies: true }), asked());
    assert.notStrictEqual(asked({ hosts: ["chat.example", "ads.example"] }), asked());
    assert.notStrictEqual(asked({ name: "Help" }), asked());
    // What it does on the page without telling anybody is no question of consent.
    assert.strictEqual(asked({ code: "begin()", styles: true }), asked());
  });

  it("leaves out what runs without being asked about", () => {
    assert.strictEqual(asked({ asks: false }), "");
  });
});
