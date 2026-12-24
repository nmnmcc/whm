/** What keeps a panel or a registrar from loading: whatever a plugin says of it, wsctl and its pages go by. */
import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Schema } from "effect";

import { FieldKey } from "#domain/CustomFields";
import * as Failure from "#plugin/Failure";
import * as Panel from "#plugin/Panel";
import * as Plugin from "#plugin/Plugin";
import * as Registrar from "#plugin/Registrar";
import * as Setting from "#plugin/Setting";
import { problemsOf } from "#plugin/Testing";
import { problems } from "#server/plugins/Loader";

const nothing = () => Failure.unsupported("Nobody asks.");
const driver = Effect.succeed({
  test: nothing,
  open: () => ({
    create: nothing,
    earlier: nothing,
    suspend: nothing,
    unsuspend: nothing,
    terminate: nothing,
    change: nothing,
    setPassword: nothing,
  }),
});

const words = {
  label: "Acme",
  about: "The panel of Acme.",
  access: { key: { label: "Token" } },
  settings: { plan: { label: "Plan" }, guest: { label: "Guest" }, disk: { label: "Disk" } },
};
const guest = Setting.Choice(["container", "machine"]);
const settings = Setting.Struct({
  plan: Setting.Line,
  guest,
  disk: Setting.when({ setting: "guest", is: "container", isDemanded: true }, Setting.OptionalLine),
});
const usual = { settings, port: 8443, usernameLength: 16, options: ["plan", "disk"], driver } as const;

const empty = Plugin.make({ name: "acme", texts: { en: { about: "Acme." } }, provides: {} });

/** The types refuse some of these already, but not where a plugin is written in JavaScript. */
const panelOf = (acme: unknown) =>
  problems({ ...empty, texts: { en: { about: "Acme.", panels: { acme: words } } }, provides: { panels: { acme } } });

const field = (key: string, required: Registrar.RegistryField["required"] = "always"): Registrar.RegistryField => ({
  key: FieldKey.make(key),
  name: { en: key },
  description: { en: "" },
  shape: { _tag: "Tick" },
  required,
  isChangeable: true,
});

const registrarAsking = (fields: ReadonlyArray<Registrar.RegistryField>) =>
  problemsOf(
    Plugin.make({
      name: "acme",
      texts: { en: { about: "Acme.", registrars: { acme: { label: "Acme", about: "Acme.", settings: {} } } } },
      provides: {
        registrars: {
          acme: Registrar.make({
            settings: Schema.Struct({}),
            abilities: [],
            fields: { ".coop": fields },
            open: nothing,
          }),
        },
      },
    }),
  );

describe("A panel", () => {
  it("loads with all that it says", () => {
    assert.deepStrictEqual(panelOf(Panel.make({ ...usual, access: ["key"], plan: "plan" })), []);
  });

  it("has words for each way in, and one at least", () => {
    assert.deepStrictEqual(panelOf(Panel.make({ ...usual, access: ["key", "user"] })), [
      "acme: The English words of its access by user are missing.",
    ]);
    assert.deepStrictEqual(panelOf(Panel.make({ ...usual, access: [] })), ["acme: Nothing lets wsctl in."]);
  });

  it("asks for a setting only on an occasion that can come, and demands it only where that is checked", () => {
    const never = Setting.when({ setting: "guest", is: "ship", isDemanded: false }, Setting.OptionalLine);
    assert.deepStrictEqual(
      panelOf(Panel.make({ ...usual, access: ["key"], settings: Schema.Struct({ ...settings.fields, disk: never }) })),
      ["The setting disk of acme is asked for when guest is ship, which nobody can choose."],
    );
    const ticked = Setting.when({ setting: "guest", is: true, isDemanded: false }, Setting.OptionalLine);
    assert.deepStrictEqual(
      panelOf(Panel.make({ ...usual, access: ["key"], settings: Schema.Struct({ ...settings.fields, disk: ticked }) })),
      ["The setting disk of acme is asked for when guest is true, which nobody can choose."],
    );
    assert.deepStrictEqual(
      panelOf(
        Panel.make({
          ...usual,
          access: ["key"],
          settings: Schema.Struct({ ...settings.fields, guest: Setting.Flag, disk: ticked }),
        }),
      ),
      [],
    );
    assert.deepStrictEqual(
      panelOf(Panel.make({ ...usual, access: ["key"], settings: Schema.Struct(settings.fields) })),
      ["The setting disk of acme is demanded on an occasion, which only settings made with Setting.Struct do."],
    );
  });

  it("keeps no secret in a product", () => {
    const plan = Setting.Secret;
    const found = panelOf(
      Panel.make({ ...usual, access: ["key"], settings: Schema.Struct({ ...settings.fields, plan }) }),
    );
    assert.include(found, "acme: The setting plan is a secret, which is none in a product.");
  });
});

describe("A registrar", () => {
  it("asks for each thing once, and only depending on what it asks as well", () => {
    assert.deepStrictEqual(
      registrarAsking([field("member"), field("since", { when: FieldKey.make("member"), is: ["1"] })]),
      [],
    );
    assert.deepStrictEqual(registrarAsking([field("since", { when: FieldKey.make("member"), is: ["1"] })]), [
      "acme: .coop asks for since depending on member, for which it does not ask.",
    ]);
    assert.deepStrictEqual(registrarAsking(Array.replicate(field("member"), 2)), [
      "acme: .coop asks for something twice under one key.",
    ]);
  });
});
