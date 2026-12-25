/** What operators ask of their customers, as a form asks it. */
import { layer } from "@effect/vitest";
import { Array, Effect, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { GetPlace, ListPlaces } from "#components/Address";
import { QuestionFields } from "#components/CustomFields";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Telling } from "#components/Frame";
import * as GoingOn from "#components/GoingOn";
import { Rights } from "#components/Rights";
import { Words } from "#components/Words";
import { type AskedField, FieldKey, Question, questionOf } from "#domain/CustomFields";
import { CountryCode } from "#domain/Text";

import { reader, router } from "../support/reader.ts";

const inCountry = (key: string, name: string): AskedField => ({
  key: FieldKey.make(key),
  name: { en: name },
  description: { en: "" },
  shape: { _tag: "Country" },
  required: "never",
});
const asked = [inCountry("birth", "Born in"), inCountry("residence", "Lives in")];

const Sent = Schema.Struct({ answers: Schema.Array(Question) });

class Answer extends Command.Service<Answer>()("test/Answer", {
  args: Sent,
  success: Schema.Void,
  error: Failure,
}) {}

const AnswerForm = Form.make("AnswerForm", { input: Sent, command: Answer, args: (sent) => sent });

const AnswerPage = Component.provide(
  Html.component({
    name: "AnswerPage",
    props: Schema.Struct({}),
    model: Schema.Null,
    message: UiSchema.TaggedEnum({}),
    reads: { words: Words },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      return Telling(h, words, null, () =>
        h.main(
          AnswerForm(h, {
            props: { subject: null, initial: { answers: Array.map(asked, (field) => questionOf(field)) } },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(...QuestionFields(h, words, fields, fields.cell("answers"), asked), fields.save());
            },
          }),
        ),
      );
    },
  }),
  [{ provider: Words, props: () => reader }, Rights, GoingOn.layer],
);

const clients = Layer.mergeAll(
  Answer.toLayer(() => Effect.void),
  ListPlaces.toLayer(() =>
    Effect.succeed({
      countries: [CountryCode.make("DE"), CountryCode.make("FR")],
      currencies: {},
      timeZones: [],
    }),
  ),
  // No country is chosen, so nobody asks for one.
  GetPlace.toLayer(() => Effect.never),
).pipe(Layer.provideMerge(router));

layer(clients.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })("Custom fields", (test) => {
  test.effect("ask for several countries in one form", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(AnswerPage, {});
      yield* play.expect(Locator.tag("select")).toHaveCount(2);
    }),
  );
});
