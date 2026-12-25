import { assert, describe, it } from "@effect/vitest";
import { Array, Result, Schema, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import {
  allRights,
  completed,
  isCopied,
  isOver,
  isWithin,
  PermissionChoice,
  permissionsOf,
  RightsForm,
  setOf,
  sets,
  without,
} from "#domain/ContactRights";
import * as Problem from "#domain/Problem";
import { HostName } from "#domain/Text";
import { AccountMailKind, ContactPermission, PermissionArea } from "#domain/Vocabulary";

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
    assert.deepStrictEqual(given("look"), ["services", "domains"]);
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

  it("includes seeing what somebody may change", () => {
    assert.deepStrictEqual(completed(["domains.change", "billing"]), ["domains", "domains.change", "billing"]);
    assert.deepStrictEqual(completed(sets.technical), completed(completed(sets.technical)));
    assert.deepStrictEqual(without(["services", "services.access", "domains"], "services"), ["domains"]);
    assert.deepStrictEqual(without(["services", "services.access"], "services.access"), ["services"]);
  });

  it("is complete in every set", () => {
    Array.forEach(Struct.keys(sets), (name) => {
      assert.sameMembers([...completed(sets[name])], [...sets[name]], name);
    });
  });
});

const wrongIn = (input: typeof RightsForm.Encoded) =>
  Result.match(Schema.decodeResult(RightsForm, { errors: "all" })(input), {
    onFailure: ({ issue }) => Array.fromIterable(Problem.ofIssue(issue)),
    onSuccess: () => [],
  });

const day = (text: string) => CalendarDate.make(text);

describe("How far somebody gets in an account", () => {
  const form = {
    permissions: { set: "look", chosen: [] },
    website: null,
    until: null,
    needsSecondStep: false,
  } as const;
  it("is one website only for what is about websites", () => {
    assert.deepStrictEqual(wrongIn({ ...form, website: "example.com" }), []);
    const billing = { set: "billing", chosen: [] } as const;
    assert.deepStrictEqual(wrongIn({ ...form, permissions: billing }), []);
    const wide = { ...form, permissions: billing, website: "example.com" };
    assert.deepStrictEqual(wrongIn(wide), [["website", { _tag: "Misshapen", shape: "whole_account" }]]);
  });

  it("ends after the last day, and not on it", () => {
    const rights = { ...allRights, until: day("2025-03-31") };
    assert.isFalse(isOver(rights, day("2025-03-31")));
    assert.isTrue(isOver(rights, day("2025-04-01")));
    assert.isFalse(isOver(allRights, day("2125-01-01")));
    assert.isFalse(isOver(null, day("2025-01-01")));
  });

  it("is given on no wider than one has it", () => {
    const own = { ...allRights, until: day("2025-03-31"), needsSecondStep: true };
    assert.isTrue(isWithin(allRights, own));
    assert.isTrue(isWithin(own, own));
    assert.isTrue(isWithin(own, { ...own, until: day("2025-03-30") }));
    assert.isFalse(isWithin(own, { ...own, until: day("2025-04-01") }));
    assert.isFalse(isWithin(own, { ...own, until: null }));
    assert.isFalse(isWithin(own, { ...own, needsSecondStep: false }));
  });

  it("says which mails are copied", () => {
    const kinds = AccountMailKind.literals;
    assert.isTrue(Array.every(kinds, isCopied(null)));
    assert.isTrue(Array.every(kinds, isCopied(allRights)));
    const website = HostName.make("example.com");
    assert.sameMembers(Array.filter(kinds, isCopied({ ...allRights, website })), ["product", "domain", "support"]);
  });
});
