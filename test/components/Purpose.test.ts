/** What somebody reads who has to show once more who they are: what they have pressed just before. */
import { layer } from "@effect/vitest";
import { Effect, Layer, Schema, Struct } from "effect";
import { Command, Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import * as Action from "#components/Action";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Telling } from "#components/Frame";
import { Front } from "#components/Front";
import * as GoingOn from "#components/GoingOn";
import * as More from "#components/More";
import { Around } from "#components/Place";
import { Purpose } from "#components/Purpose";
import { Rights } from "#components/Rights";
import { Words } from "#components/Words";

import { frames, reader, router } from "../support/reader.ts";

class Do extends Command.Service<Do>()("test/Do", { args: {}, success: Schema.Void, error: Failure }) {}

const once = { command: Do, args: () => ({}) };
const Button = Action.make("Button", Schema.Null, once);
const Menu = More.make("Menu", Schema.Null, { lock: More.doing(once) });
const Called = Schema.Struct({ name: Schema.NonEmptyString });
const Calling = Form.make("Calling", { ...once, input: Called, names: Struct.get("name") });

const Read = Html.component({
  name: "Read",
  model: Schema.Null,
  message: Schema.Never,
  reads: { purpose: Purpose },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.output(`${h.reads.purpose.operation}, ${h.reads.purpose.object}`),
});

const Page = Component.provide(
  Html.component({
    name: "Page",
    props: Schema.Struct({ title: Schema.NullOr(Schema.String) }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { words: Words },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const calling = (key: string) =>
        Calling(h, {
          key,
          props: { success: null, initial: { name: key }, subject: null },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(fields.text(fields.cell("name"), { label: key }), fields.submit(`Call ${key}`));
          },
        });
      return Telling(h, words, null, () =>
        h.main(
          Button(h, { key: "plain", props: { subject: null, label: "Connect", object: "Aoi ID" } }),
          Button(h, {
            key: "asked",
            props: { subject: null, label: "Remove", doubt: { question: "Remove Mara Weber?" } },
          }),
          Menu(h, {
            props: {
              subject: null,
              label: "Work laptop",
              entries: [{ name: "lock", label: "Lock", icon: "lock" }],
              shown: 1,
            },
          }),
          calling("page"),
          Front(h, { props: { name: "do", title: h.props.title }, slots: { form: calling("front") } }),
          Read(h, {}),
        ),
      );
    },
  }),
  [{ provider: Words, props: () => reader }, Rights, Around, GoingOn.layer],
);

const services = Layer.mergeAll(
  frames,
  Do.toLayer(() => Effect.void),
  router,
).pipe(Layer.provideMerge(TestHost.layer()));

const button = (name: string) => HtmlLocator.role("button", { name });
const read = Locator.tag("output");

layer(services, { buildPerTest: true })("What somebody has asked for", (test) => {
  test.effect("is what they pressed, and about what", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, { title: null });
      yield* play.click(button("Connect"));
      yield* play.expect(read).toHaveText("Connect, Aoi ID");
      yield* play.click(button("Remove"));
      yield* play.click(Locator.inside(HtmlLocator.role("alertdialog"), button("Remove")));
      yield* play.expect(read).toHaveText("Remove Mara Weber?, null");
      yield* play.click(button("Lock"));
      yield* play.expect(read).toHaveText("Lock, Work laptop");
      yield* play.click(button("Call page"));
      yield* play.expect(read).toHaveText("null, page");
    }),
  );

  test.effect("has the title of the form in front of the page", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, { title: "Add member" });
      yield* play.click(button("Call front"));
      yield* play.expect(read).toHaveText("Add member, front");
    }),
  );
});
