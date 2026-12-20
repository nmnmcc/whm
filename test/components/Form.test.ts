import { assert, describe, it, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Redacted, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlServer } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { FormFocusInvalid } from "effect/ui/kit";

import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Rights } from "#components/Rights";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { Refused } from "#domain/Errors";
import type { Currency } from "#domain/Money";
import { CurrencyCode, Line } from "#domain/Text";
import { shared } from "#localization/catalogs/de/shared";
import * as Reader from "#localization/Words";

const euro: Currency = { code: CurrencyCode.make("EUR"), decimals: 2 };
const berlin = DateTime.zoneMakeNamedUnsafe("Europe/Berlin");
const openedAt = DateTime.makeUnsafe("2026-03-01T12:00:00Z");
const words: Wording = {
  ...Reader.make({ language: "de", region: null, timeZone: null }, { language: "en", timeZone: berlin }, shared),
  openedAt,
  today: CalendarDate.ofInstant(DateTime.setZone(openedAt, berlin)),
  passwordLength: 12,
};

const Fee = Schema.Struct({ name: Line, price: Amount.Positive, aliases: Schema.Array(Line) });

class AddFee extends Command.Service<AddFee>()("test/AddFee", {
  args: { fee: Fee },
  success: Schema.String,
  error: Failure,
}) {}

const FeeForm = Form.make("FeeForm", { input: Fee, command: AddFee, args: (fee) => ({ fee }) });

const Password = Schema.Struct({ password: Schema.Redacted(Line) });

class ChoosePassword extends Command.Service<ChoosePassword>()("test/ChoosePassword", {
  args: Password,
  success: Schema.Void,
  error: Failure,
}) {}

const PasswordForm = Form.make("PasswordForm", {
  input: Password,
  command: ChoosePassword,
  args: (password) => password,
});

const scene = (initial: typeof Fee.Encoded) =>
  HtmlScene.make(
    FeeForm,
    { subject: null, initial },
    {
      elements: Html.vocabulary,
      view: (form, h) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          fields.text(fields.cell("name"), { label: "Name" }),
          fields.amount(fields.cell("price"), euro, { label: "Preis" }),
          fields.lines(fields.cell("aliases"), { label: "Weitere Namen" }),
          fields.submit("Speichern"),
        );
      },
    },
  );

/** Forms as the server sends them: one that is not filled in yet, and one with a secret. */
const Forms = Html.component({
  name: "Both",
  props: Schema.Struct({}),
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({ Done: {} }),
}).make({
  init: () => ({}),
  update: { Done: ($) => $.model },
  view: (h) =>
    h.main(
      FeeForm(h, {
        props: { subject: null, initial: { name: "", price: 0, aliases: ["a setup to finish"] } },
        view: (form) => form.root(h.form).children(),
      }),
      PasswordForm(h, {
        props: { subject: null, initial: { password: Redacted.make("a secret") } },
        view: (form) => form.root(h.form).children(),
      }),
    ),
});
const Both = Component.provide(Forms, [Rights]);
const clients = Layer.merge(
  AddFee.toLayer(() => Effect.succeed("")),
  ChoosePassword.toLayer(() => Effect.void),
);

const name = HtmlLocator.role("textbox", { name: "Name" });
const price = HtmlLocator.role("textbox", { name: "Preis" });
const save = HtmlLocator.role("button", { name: "Speichern" });

const aliases = HtmlLocator.role("textbox", { name: /Weitere Namen/ });
const outcome = HtmlLocator.role("status");

const setup = { name: "Setup", price: 123_450, aliases: [] };
/** What becomes of it is up to the form, so only what is sent counts here. */
const sending = AddFee.make({ fee: Fee.make({ ...setup, price: Amount.Positive.make(setup.price) }) }).pipe(
  Command.match({ onSuccess: String, onFailure: String }),
);

describe("A form", () => {
  it.effect("says what is wrong once it is sent, and gives nothing away", () =>
    Effect.gen(function* () {
      const s = yield* scene({ name: "", price: 0, aliases: [] });
      s.expect(name)
        .toHaveAttribute("aria-invalid", false)
        .click(save)
        .expectExact(FormFocusInvalid)
        .resolve(FormFocusInvalid, Component.noop)
        .expect(name)
        .toHaveAttributes({ "aria-invalid": "true", "aria-required": "true" })
        .expect(price)
        .toHaveAttribute("aria-invalid", "true")
        .expect(aliases)
        .toHaveAttributes({ "aria-invalid": false, "aria-required": false })
        // It is right as soon as it is, not when the form is sent again.
        .type(name, "Setup")
        .expect(name)
        .toHaveAttribute("aria-invalid", false);
    }),
  );

  it.effect("reads an amount as its reader writes it", () =>
    Effect.gen(function* () {
      const s = yield* scene({ name: "Setup", price: 1, aliases: [] });
      s.expect(price)
        .toHaveValue("0,01")
        .type(price, "1.234,50")
        .expect(price)
        .toHaveValue("1.234,50")
        .click(save)
        .expectExact(sending)
        .resolve(AddFee, "fee")
        .emitted({ _tag: "Sent", result: "fee", values: setup });
    }),
  );

  it.effect("keeps what does not read as an amount", () =>
    Effect.gen(function* () {
      const s = yield* scene(setup);
      s.type(price, "viel")
        .click(save)
        .expectExact(FormFocusInvalid)
        .resolve(FormFocusInvalid, Component.noop)
        .expect(price)
        .toHaveValue("viel")
        .expect(price)
        .toHaveAttribute("aria-invalid", "true");
    }),
  );

  it.effect("is sent once, however often someone presses", () =>
    Effect.gen(function* () {
      const s = yield* scene(setup);
      s.click(save)
        .keepPending(AddFee)
        .click(save)
        .submit(name)
        .expectExact(sending)
        .expect(save)
        .toHaveAttribute("aria-busy", "true")
        .resolve(AddFee, "fee")
        .emitted({ _tag: "Sent", result: "fee", values: setup })
        .expect(outcome)
        .toHaveText(shared.common.saved);
    }),
  );

  it.effect("says why it was refused, and holds what was typed", () =>
    Effect.gen(function* () {
      const s = yield* scene(setup);
      s.type(name, "Setup 2")
        .click(save)
        .fail(AddFee, new Refused({ rule: "roles_name_taken" }))
        .expect(outcome)
        .toHaveText(shared.rule.roles_name_taken)
        .expect(name)
        .toHaveValue("Setup 2");
    }),
  );

  it.effect("follows what it is about until someone types", () =>
    Effect.gen(function* () {
      const s = yield* scene(setup);
      s.props({ subject: null, initial: { ...setup, name: "Elsewhere" } })
        .expect(name)
        .toHaveValue("Elsewhere")
        .type(name, "Here")
        .props({ subject: null, initial: { ...setup, name: "Elsewhere again" } })
        .expect(name)
        .toHaveValue("Here");
    }),
  );
});

layer(clients)("A form from the server", ({ effect }) => {
  effect("is there before it is filled in, but its secrets are not", () =>
    Effect.gen(function* () {
      const { state } = yield* HtmlServer.renderToHtml(Both, {});
      const kept = yield* Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(state);
      assert.include(kept, "a setup to finish");
      assert.notInclude(kept, "a secret");
    }),
  );
});
