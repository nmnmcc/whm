/** What the form for the settings of a plugin says of each of them follows from the schema that the plugin has. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Result, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Telling } from "#components/Frame";
import { GoingOn, GoOn } from "#components/GoingOn";
import { Rights } from "#components/Rights";
import { Words } from "#components/Words";
import { Refused } from "#domain/Errors";
import { blankSettings, type Field, fieldsOf, ModuleSettings } from "#domain/Modules";
import * as Setting from "#plugin/Setting";
import { brought, ModuleFields } from "#staff/ModuleFields";

import { reader, router } from "../support/reader.ts";

/** One of each, by the name that the form gives it, as a plugin declares them. */
const settings = Setting.Struct({
  holder: Setting.Line,
  plan: Setting.Line,
  bank: Setting.OptionalLine,
  certificate: Setting.Text,
  server: Setting.Address,
  token: Setting.Secret,
  key: Setting.SecretText,
  live: Setting.Flag,
  tries: Setting.when({ setting: "live", is: true, isDemanded: false }, Setting.optional(Setting.Number)),
  retries: Setting.Number,
  limit: Setting.optional(Setting.Number),
  instructions: Setting.Translated,
  mode: Setting.Choice(["slow", "fast"]),
  pause: Setting.when({ setting: "mode", is: "slow", isDemanded: true }, Setting.optional(Setting.Number)),
  burst: Setting.when({ setting: "mode", is: "fast", isDemanded: true }, Setting.optional(Setting.Number)),
  remark: Setting.when({ setting: "mode", is: "slow", isDemanded: false }, Setting.OptionalLine),
});
const fields = Array.map(fieldsOf(settings), (field): Field => ({
  ...field,
  // What there is of it is known, as with the packages of a panel.
  ...(field.name === "plan" ? { input: { _tag: "Choice", choices: ["small", "large"] } } : {}),
  label: { en: field.name },
  hint: null,
  choices: {},
}));

const Sent = Schema.Struct({ settings: ModuleSettings });

class SaveSettings extends Command.Service<SaveSettings>()("test/SaveSettings", {
  args: Sent,
  success: Schema.Void,
  error: Failure,
}) {}

const SettingsForm = Form.make("SettingsForm", { input: Sent, command: SaveSettings, args: (sent) => sent });

const SettingsPage = Component.provide(
  Html.component({
    name: "SettingsPage",
    /** What the operator has written already. */
    props: Schema.Struct({ written: ModuleSettings }),
    model: Schema.Null,
    message: UiSchema.TaggedEnum({}),
    reads: { words: Words },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      return Telling(h, words, () =>
        h.main(
          SettingsForm(h, {
            props: {
              subject: null,
              initial: { settings: { ...blankSettings(fields), ...h.props.written } },
            },
            view: (form) => {
              const drawn = Fields.of(h, words, form);
              return drawn.form(
                ModuleFields(h, drawn, drawn.cell("settings"), { inputs: brought(words, fields) }),
                drawn.save(),
              );
            },
          }),
        ),
      );
    },
  }),
  [{ provider: Words, props: () => reader }, Rights, GoingOn, GoOn.layer],
);

/** The server demands what the schema of the plugin does, which the page does not have. */
const clients = SaveSettings.toLayer(({ settings: { plan } }) =>
  plan === "" ? Effect.fail(new Refused({ rule: "module_settings_incomplete" })) : Effect.void,
).pipe(Layer.provideMerge(router));

layer(clients.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })(
  "The settings of a plugin",
  (test) => {
    test.effect("say which of them may be left out, and nothing of the rest", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(SettingsPage, { written: {} });
        const form = play.expect(Locator.tag("form"));
        const optional = ["bank", "limit", "remark"];
        yield* Effect.forEach(optional, (name) => form.toHaveText(new RegExp(`${name}\\(optional\\)`)));
        // A choice always has a value, so it is no question whether that may be left out.
        const others = Array.filterMap(fields, ({ name }) =>
          Array.contains([...optional, "burst", "mode", "tries"], name) ? Result.failVoid : Result.succeed(name),
        );
        assert.lengthOf(others, 10);
        yield* Effect.forEach(others, (name) => form.toHaveText(new RegExp(`${name}(?!\\(optional\\))`)));
      }),
    );

    test.effect("ask for what goes with a switch once it is on, right below it", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(SettingsPage, { written: {} });
        const tries = HtmlLocator.role("textbox", { name: "tries" });
        yield* play.expect(tries).toHaveCount(0);
        yield* play.click(HtmlLocator.role("checkbox", { name: "live" }));
        yield* play.expect(tries).toHaveCount(1);
        yield* play.expect(Locator.tag("form")).toHaveText(/remark.*live.*tries/);
      }),
    );

    test.effect("tell that a choice is missing where none was made", () =>
      Effect.gen(function* () {
        const plan = HtmlLocator.role("combobox", { name: "plan" });
        const play = yield* HtmlPlay.make(SettingsPage, { written: { plan: "" } });
        yield* play.expect(plan).toHaveAttribute("aria-invalid", false);
        yield* play.click(HtmlLocator.role("button", { name: "Speichern" }));
        yield* play.expect(plan).toHaveAttribute("aria-invalid", "true");
      }),
    );

    test.effect("need a text in one language, and not in every one", () =>
      Effect.gen(function* () {
        const english = HtmlLocator.role("textbox", { name: "instructions" });
        const none = yield* HtmlPlay.make(SettingsPage, { written: {} });
        yield* none.expect(english).toHaveAttribute("required", "");
        const german = yield* HtmlPlay.make(SettingsPage, { written: { instructions: { de: "An unsere Bank." } } });
        yield* german.expect(english).toHaveAttribute("required", false);
      }),
    );
  },
);
