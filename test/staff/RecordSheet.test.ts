import { layer } from "@effect/vitest";
import { Array, Effect, Layer, Schema, Struct } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { Telling } from "#components/Toasts";
import { Words } from "#components/Words";
import { Draft } from "#domain/Message";
import { variablesOf } from "#domain/Templates";
import { setup } from "#localization/catalogs/en/staff/setup";
import { RecordSheet } from "#staff/pages/setup/RecordSheet";

import { reader, router } from "../support/reader.ts";

const Written = Schema.toEncoded(Draft);
const variables = variablesOf("ServiceWelcome");

/** The sheet of a mail, and what its text is after each change. */
const SheetPage = Component.provide(
  Html.component({
    name: "SheetPage",
    props: Schema.Struct({ body: Schema.String }),
    model: Written,
    message: UiSchema.TaggedEnum({ Changed: { draft: Written } }),
    reads: { words: Words },
  }).make({
    init: ({ props: { body } }) => ({ subject: "Service set up", body }),
    update: { Changed: ($, { draft }) => $.set(draft) },
    view: (h, draft) =>
      Telling(h, h.reads.words.messages.common, null, () => [
        h.main(
          RecordSheet(h, {
            props: {
              draft,
              insertable: Array.map(["domain", "product", "dueOn"] as const, (name) => ({
                name,
                label: setup.mails.short[name],
                value: "",
              })),
              variables,
              labels: Struct.pick(setup.mails, [
                "addValue",
                "always",
                "button",
                "ifGiven",
                "insert",
                "shown",
                "subject",
                "text",
                "title",
                "value",
                "valueName",
                "values",
              ]),
              language: "en",
              paths: { subject: "subject", body: "body" },
              button: "View service",
              problems: { subject: null, body: null },
              maySend: true,
            },
            onEmit: { Changed: ({ draft: next }) => ({ _tag: "Changed", draft: next }) },
          }),
          h.output.class("said").children(draft.body),
          h.button
            .on("click", () => ({ _tag: "Changed" as const, draft: { ...draft, body: "Domain: {{domain}}" } }))
            .children("Reset"),
        ),
      ]),
  }),
  [{ provider: Words, props: () => reader }],
);

const named = (name: string) => HtmlLocator.role("textbox", { name });
const said = Locator.className("said");
/** What a row says, by the place that it had in the mail. */
const inRow = (row: number, field: "name" | "value") => Locator.attr("id", `body-${row}-${field}`);

layer(router.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })(
  "The sheet of a mail",
  ({ effect }) => {
    effect("has a row for each value, and changes only what somebody changes", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(SheetPage, {
          body: "Product: {{product}}\n{{#domain}}\nDomain: {{domain}}\n{{/domain}}\n\n{{link}}",
        });
        yield* play.expect(inRow(2, "name")).toHaveValue("Domain");
        yield* play.type(inRow(1, "value"), "{{product}}, new");
        yield* play
          .expect(said)
          .toHaveText("Product: {{product}}, new {{#domain}} Domain: {{domain}} {{/domain}} {{link}}");
      }),
    );

    effect("leaves out what is not filled in yet, and puts what is new before the button", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(SheetPage, { body: "{{link}}" });
        yield* play.click(HtmlLocator.role("button", { name: "Values" }));
        yield* play.type(named("Name"), "Domain");
        yield* play.expect(said).toHaveText("{{link}}");
        yield* play.expect(Locator.className("field-problem")).toHaveText("Pflichtfeld");
        yield* play.type(named("Value"), "{{domain}}");
        yield* play.expect(said).toHaveText("Domain: {{domain}} {{link}}");
      }),
    );

    effect("follows the text if that changes elsewhere, and keeps a row that has only a name while it is written", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(SheetPage, { body: "Product: {{product}}" });
        yield* play.click(HtmlLocator.role("button", { name: "Add value" }));
        yield* play.type(inRow(2, "name"), "Due date");
        yield* play.type(named("Subject"), "Set up");
        yield* play.expect(inRow(2, "name")).toHaveValue("Due date");
        yield* play.click("Reset");
        yield* play.expect(named("Name")).toHaveValue("Domain");
      }),
    );

    effect("tells of a variable that the mail does not have where it is written", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(SheetPage, { body: "Product: {{product}}" });
        yield* play.type(named("Value"), "{{prodcut}}");
        yield* play.expect(Locator.className("field-problem")).toHaveText(/prodcut/);
      }),
    );
  },
);
