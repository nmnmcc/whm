import { assert, describe, it } from "@effect/vitest";
import { Array, Result, Schema } from "effect";

import { PermissionChoice, permissionsOf, setOf, sets } from "#domain/ContactRights";
import * as Problem from "#domain/Problem";
import { ContactPermission, PermissionArea } from "#domain/Vocabulary";

const read = Schema.decodeUnknownResult(PermissionChoice, { errors: "all" });
const write = Schema.encodeResult(PermissionChoice);

const given = (set: keyof typeof sets) => Result.getOrThrow(read({ set, chosen: ["mails"] }));

const wrong = (choice: typeof PermissionChoice.Encoded) =>
  Result.match(read(choice), {
    onFailure: ({ issue }) => Array.fromIterable(Problem.ofIssue(issue)),
    onSuccess: () => [],
  });

describe("What somebody may do in an account", () => {
  it("is given as a set by its name", () => {
    assert.deepStrictEqual(given("everything"), ContactPermission.literals);
    assert.deepStrictEqual(given("billing"), ["billing"]);
    assert.deepStrictEqual(given("look"), ["services", "domains", "projects"]);
  });

  it("is recognized as a set, in whatever order it is on record", () => {
    assert.strictEqual(setOf(Array.reverse(sets.look)), "look");
    assert.strictEqual(setOf(Array.reverse(ContactPermission.literals)), "everything");
    assert.strictEqual(setOf(["billing", "quotes"]), "chosen");
    assert.deepStrictEqual(write(["billing"]), Result.succeed({ set: "billing", chosen: ["billing"] }));
    assert.deepStrictEqual(write(["support"]), Result.succeed({ set: "chosen", chosen: ["support"] }));
  });

  it("has to be said", () => {
    assert.deepStrictEqual(wrong({ set: null, chosen: [] }), [["set", { _tag: "Missing" }]]);
    assert.deepStrictEqual(wrong({ set: "chosen", chosen: [] }), [["chosen", { _tag: "Missing" }]]);
  });

  it("stands under one heading each", () => {
    assert.sameMembers(Array.flatMap(PermissionArea.literals, permissionsOf), [...ContactPermission.literals]);
  });
});
