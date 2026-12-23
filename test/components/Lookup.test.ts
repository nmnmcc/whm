import { layer } from "@effect/vitest";
import { Array, Effect, Layer, Schema, String } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { Lookup } from "#components/Lookup";
import { Telling } from "#components/Toasts";
import { Words } from "#components/Words";

import { reader, router } from "../support/reader.ts";

const everyone = [
  { value: "1", label: "Ada", detail: "ada@example.com" },
  { value: "2", label: "Bob", detail: "bob@example.com" },
];

/** A field of which another finds the people, by whatever is known of them. */
const PeoplePage = Component.provide(
  Html.component({
    name: "PeoplePage",
    props: Schema.Struct({}),
    model: Schema.Struct({ text: Schema.String, chosen: Schema.NullOr(Schema.String) }),
    message: UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Picked: { value: Schema.String } }),
    reads: { words: Words },
  }).make({
    init: () => ({ text: "", chosen: null }),
    update: {
      Typed: ($, { text }) => ({ ...$.model, text }),
      Picked: ($, { value }) => ({ ...$.model, chosen: value }),
    },
    view: (h, { chosen, text }) =>
      Telling(h, h.reads.words.messages.common, null, () => [
        h.main(
          Lookup(h, {
            props: {
              about: { id: "person", label: "Person", isRequired: true },
              options: text === "" ? [] : Array.filter(everyone, ({ detail }) => String.includes(text)(detail)),
              value: null,
              empty: "Nobody",
            },
            onEmit: {
              Typed: (typed) => ({ _tag: "Typed", text: typed.text }),
              Picked: ({ value }) => ({ _tag: "Picked", value }),
            },
          }),
          h.output(chosen),
        ),
      ]),
  }),
  [{ provider: Words, props: () => reader }],
);

const person = HtmlLocator.role("combobox", { name: "Person" });

layer(router.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })(
  "A field that looks for something",
  ({ effect }) => {
    effect("shows whatever was found for the text, though its name does not have the text", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(PeoplePage, {});
        yield* play.type(person, "bob@example");
        yield* play.click(HtmlLocator.role("option", { name: /Bob/ }));
        yield* play.expect(HtmlLocator.role("status")).toHaveText("2");
      }),
    );
  },
);
