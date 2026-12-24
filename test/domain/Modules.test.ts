import { assert, describe, it } from "@effect/vitest";
import { Option, pipe, Result, Schema } from "effect";

import { abilitiesIn, blankSettings, canHave, fieldsOf, planNamed, understands } from "#domain/Modules";
import * as Problem from "#domain/Problem";
import * as Setting from "#plugin/Setting";

describe("Modules", () => {
  it("tell a form what their settings are", () => {
    const plugin = Schema.Struct({
      keepMethods: Setting.Flag,
      publishableKey: Setting.OptionalLine,
      certificate: Setting.Text,
      secretKey: Setting.Secret,
      privateKey: Setting.SecretText,
      instructions: Setting.Translated,
      mode: Setting.Choice(["live", "test"]),
      retries: Setting.Number.check(Schema.isBetween({ minimum: 1, maximum: 9 })),
      limit: Setting.optional(Setting.Number),
    });
    const occasion = null;
    assert.deepStrictEqual(fieldsOf(plugin), [
      { name: "keepMethods", input: { _tag: "Flag" }, isRequired: false, occasion },
      { name: "publishableKey", input: { _tag: "Text", lines: false }, isRequired: false, occasion },
      { name: "certificate", input: { _tag: "Text", lines: true }, isRequired: true, occasion },
      { name: "secretKey", input: { _tag: "Secret", lines: false }, isRequired: true, occasion },
      { name: "privateKey", input: { _tag: "Secret", lines: true }, isRequired: true, occasion },
      { name: "instructions", input: { _tag: "Translated" }, isRequired: true, occasion },
      { name: "mode", input: { _tag: "Choice", choices: ["live", "test"] }, isRequired: false, occasion },
      { name: "retries", input: { _tag: "Number" }, isRequired: true, occasion },
      { name: "limit", input: { _tag: "Number" }, isRequired: false, occasion },
    ]);
  });

  it("ask for some settings on an occasion only, and demand them then", () => {
    const ofContainers = { setting: "guest", is: "container", isDemanded: true };
    const ofMachines = { setting: "guest", is: "machine", isDemanded: false };
    const settings = Setting.Struct({
      guest: Setting.Choice(["container", "machine"]),
      disk: Setting.when(ofContainers, Setting.optional(Setting.Number)),
      bridge: Setting.when(ofContainers, Setting.OptionalLine),
      clone: Setting.when(ofMachines, Setting.optional(Setting.Number.check(Schema.isGreaterThan(0)))),
    });
    assert.deepStrictEqual(fieldsOf(settings).slice(1), [
      { name: "disk", input: { _tag: "Number" }, isRequired: true, occasion: ofContainers },
      { name: "bridge", input: { _tag: "Text", lines: false }, isRequired: true, occasion: ofContainers },
      { name: "clone", input: { _tag: "Number" }, isRequired: false, occasion: ofMachines },
    ]);
    const blank = { disk: null, bridge: "", clone: null };
    /** What is wrong with settings, by where it is. */
    const problemsFor = (guest: string) =>
      pipe(
        Schema.decodeUnknownResult(settings, { errors: "all" })({ ...blank, guest }),
        Result.getFailure,
        Option.map(({ issue }) => Problem.ofIssue(issue)),
      );
    assert.deepStrictEqual(problemsFor("machine"), Option.none());
    assert.deepStrictEqual(
      problemsFor("container"),
      Option.some(
        new Map<string, Problem.Problem>([
          ["disk", { _tag: "Missing" }],
          ["bridge", { _tag: "Missing" }],
        ]),
      ),
    );
  });

  it("ask for some settings only once another is ticked", () => {
    const settings = Setting.Struct({
      reseller: Setting.Flag,
      accounts: Setting.when({ setting: "reseller", is: true, isDemanded: true }, Setting.optional(Setting.Number)),
    });
    const isRight = Schema.is(settings);
    assert.isTrue(isRight({ reseller: false, accounts: null }));
    assert.isFalse(isRight({ reseller: true, accounts: null }));
    assert.isTrue(isRight({ reseller: true, accounts: 5 }));
  });

  it("begin a product of a panel with the plan that has a name, and nothing else", () => {
    const field = { label: {}, hint: null, choices: {}, isRequired: false, occasion: null };
    const fields = [
      { ...field, name: "package", input: { _tag: "Text", lines: false } },
      { ...field, name: "reseller", input: { _tag: "Flag" } },
      { ...field, name: "accounts", input: { _tag: "Number" } },
      { ...field, name: "zone", input: { _tag: "Choice", choices: ["one", "two"] } },
    ] as const;
    assert.deepStrictEqual(blankSettings(fields), { package: "", reseller: false, accounts: null, zone: "one" });
    assert.deepStrictEqual(planNamed({ fields, name: "acme", plan: "package" }, "gold"), {
      name: "acme",
      settings: { package: "gold", reseller: false, accounts: null, zone: "one" },
    });
    assert.isNull(planNamed({ fields, name: "acme", plan: null }, "gold"));
  });

  it("say what an option of a product may set at a panel", () => {
    const options = ["package", "disk", "addon"];
    assert.isTrue(understands(options, "disk"));
    assert.isTrue(understands(options, "addon3"));
    assert.isFalse(understands(options, "traffic"));
    assert.isFalse(understands(["package"], "addon1"));
  });

  it("say what a domain can have at its registrar, and by hand only what staff can give it", () => {
    const named = { acme: { kind: "registrar", label: { en: "Acme" }, abilities: ["release"] } } as const;
    assert.isTrue(canHave(abilitiesIn(named, null), "idProtection"));
    assert.isFalse(canHave(abilitiesIn(named, null), "records"));
    assert.isFalse(canHave(abilitiesIn(named, "acme"), "idProtection"));
    // The registrar of a domain that has left stays in the books when its plugin is gone.
    assert.isFalse(canHave(abilitiesIn(named, "gone"), "idProtection"));
  });
});
