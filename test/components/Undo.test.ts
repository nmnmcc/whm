/** What was done is taken back by the button in what is told of it, or by a key. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { ToasterRelay, ToastProvider } from "effect/ui/kit";
import { Locator, TestHost } from "effect/ui/testing";

import { Telling } from "#components/Frame";
import * as GoingOn from "#components/GoingOn";
import { Rights } from "#components/Rights";
import { Undo, undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";

import { reader, router } from "../support/reader.ts";

const Deed = Schema.Literals(["Heizen", "Lüften"]);

/** Two things to do, and which of them were taken back. */
const Deeds = Html.component({
  name: "Deeds",
  model: Schema.Array(Deed),
  message: UiSchema.TaggedEnum({ Did: { deed: Deed }, TookBack: { deed: Deed } }),
  reads: { words: Words },
}).make({
  init: () => [],
  update: {
    Did: ($, { deed }) => $.set($.model).send(ToastProvider, undoable($.reads.words, deed, deed)),
    TookBack: ($, { deed }) => $.set([...$.model, deed]),
  },
  subscriptions: () => Array.map(Deed.literals, (deed) => undone(deed, () => ({ _tag: "TookBack", deed }) as const)),
  view: (h, returned) =>
    h.main(
      ToasterRelay(h, {}),
      ...Array.map(Deed.literals, (deed) => h.button.on("click", { _tag: "Did", deed }).children(`${deed} beginnen`)),
      h.output(Array.join(returned, ", ")),
    ),
});

const Page = Component.provide(
  Html.component({
    name: "Page",
    props: Schema.Struct({ hasKey: Schema.Boolean }),
    model: Schema.Null,
    message: UiSchema.TaggedEnum({ Pressed: { id: Schema.String } }),
    reads: { words: Words },
  }).make({
    init: () => null,
    update: { Pressed: ($, { id }) => $.run(Undo.make({ id }).pipe(Command.asNoop)) },
    view: (h) =>
      Telling(h, h.reads.words, { pressed: (id) => ({ _tag: "Pressed", id }) as const, hasKey: h.props.hasKey }, () =>
        Deeds(h, {}),
      ),
  }),
  [{ provider: Words, props: () => reader }, Rights, GoingOn.layer, Undo.layer],
);

const returned = Locator.tag("output");
const begin = (deed: typeof Deed.Type) => HtmlLocator.role("button", { name: `${deed} beginnen` });

layer(router.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })("What was done", (test) => {
  test.effect("is taken back by the key of staff one after the other, beginning with the last", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, { hasKey: true });
      yield* play.click(begin("Heizen"));
      yield* play.click(begin("Lüften"));
      yield* play.press("z");
      yield* play.expect(returned).toHaveText("Lüften");
      yield* play.press("z");
      yield* play.expect(returned).toHaveText("Lüften, Heizen");
      assert.isTrue(Exit.isFailure(yield* Effect.exit(play.press("z"))));
    }),
  );

  test.effect("is taken back only by the button where there are no keys", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, { hasKey: false });
      yield* play.click(begin("Heizen"));
      // It fails, as nothing listens for a key.
      assert.isTrue(Exit.isFailure(yield* Effect.exit(play.press("z"))));
      yield* play.click(HtmlLocator.role("button", { name: "Rückgängig" }));
      yield* play.expect(returned).toHaveText("Heizen");
    }),
  );
});
