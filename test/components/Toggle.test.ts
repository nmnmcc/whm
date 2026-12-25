/** A switch on a page that asks a slow server again after each change, as all pages do. */
import { assert, layer } from "@effect/vitest";
import { Array, Context, Effect, Layer, Option, Ref, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { Command, Component, Query } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import * as Action from "#components/Action";
import { changing, known } from "#components/Everything";
import { Failure } from "#components/Failure";
import { Telling } from "#components/Frame";
import * as GoingOn from "#components/GoingOn";
import { Rights } from "#components/Rights";
import * as Toggle from "#components/Toggle";
import { Undo } from "#components/Undo";
import { Words } from "#components/Words";
import { NotFound } from "#domain/Errors";

import { reader, router } from "../support/reader.ts";

/** How the light is, and whether the server does what it is told. */
class Server extends Context.Service<
  Server,
  { readonly isOn: Ref.Ref<boolean>; readonly isWilling: Ref.Ref<boolean> }
>()("test/Server") {
  static readonly layer = Layer.effect(this, Effect.all({ isOn: Ref.make(false), isWilling: Ref.make(true) }));
}

class GetLight extends Query.Service<GetLight>()("test/GetLight", { success: Schema.Boolean, ...known }) {}
class Turn extends Command.Service<Turn>()("test/Turn", {
  args: { isOn: Schema.Boolean },
  success: Schema.Void,
  error: Failure,
  ...changing,
}) {}
/** Changes something else, after which the page asks for all of it again. */
class Paint extends Command.Service<Paint>()("test/Paint", { success: Schema.Void, error: Failure, ...changing }) {}

const Light = Toggle.make("Light", Schema.Null, (_, isOn) => Turn.make({ isOn }));
const PaintButton = Action.make("PaintButton", Schema.Null, { command: Paint, args: () => ({}) });

const Page = Component.provide(
  Html.component({
    name: "Page",
    model: Schema.Null,
    message: Schema.Never,
    reads: { words: Words },
    queries: { light: { query: GetLight, args: () => ({}) } },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const isOn = Option.getOrElse(AsyncResult.value(h.queries.light), () => false);
      return Telling(h, h.reads.words, null, () =>
        h.main(
          Light(h, { props: { subject: null, id: "light", isOn, label: "Licht", told: { on: "An", off: "Aus" } } }),
          PaintButton(h, { props: { subject: null, label: "Streichen" } }),
        ),
      );
    },
  }),
  [{ provider: Words, props: () => reader }, Rights, GoingOn.layer, Undo.layer],
);

const light = HtmlLocator.role("switch", { name: "Licht" });

const services = Layer.mergeAll(
  GetLight.toLayer(
    // It says how the light is when it is asked, and takes a while to say it.
    Effect.map(
      Server,
      ({ isOn }) =>
        () =>
          Effect.tap(Ref.get(isOn), () => Effect.sleep("1 second")),
    ),
  ),
  Turn.toLayer(
    Effect.map(
      Server,
      ({ isOn, isWilling }) =>
        (wish) =>
          Effect.flatMap(Ref.get(isWilling), (willing) =>
            willing ? Ref.set(isOn, wish.isOn) : Effect.fail(new NotFound()),
          ),
    ),
  ),
  Paint.toLayer(() => Effect.void),
  router,
).pipe(Layer.provideMerge(Server.layer));

for (const flush of ["first", "queued", "last"] as const) {
  layer(services.pipe(Layer.provideMerge(TestHost.layer({ flush }))), { buildPerTest: true })(
    `A switch, with the page drawn ${flush}`,
    (test) => {
      const begin = Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Page, {});
        yield* TestClock.adjust("2 seconds");
        /** Looks at it all the time until every answer is there. */
        const stays = (isOn: boolean) =>
          Effect.forEach(Array.range(1, 40), () =>
            Effect.andThen(play.expect(light).toBeChecked(isOn), TestClock.adjust("100 millis")),
          );
        return { play, stays };
      });

      test.effect("stays as it was last pressed, whatever answers to an earlier question come in", () =>
        Effect.gen(function* () {
          const { play, stays } = yield* begin;
          yield* play.click(light);
          yield* TestClock.adjust("500 millis");
          yield* play.expect(light).toBeChecked();
          yield* play.click(light);
          yield* stays(false);
          assert.isFalse(yield* Ref.get((yield* Server).isOn));
        }),
      );

      test.effect("follows the server again once that has answered, although it said the same all the time", () =>
        Effect.gen(function* () {
          const { play, stays } = yield* begin;
          yield* play.click(light);
          yield* play.click(light);
          yield* stays(false);
          // Somebody else turns it on.
          yield* Ref.set((yield* Server).isOn, true);
          yield* play.click(HtmlLocator.role("button", { name: "Streichen" }));
          yield* TestClock.adjust("2 seconds");
          yield* stays(true);
        }),
      );

      test.effect("goes back to what it was before a press that is refused, and no further", () =>
        Effect.gen(function* () {
          const { play, stays } = yield* begin;
          yield* play.click(light);
          yield* Ref.set((yield* Server).isWilling, false);
          yield* play.click(light);
          yield* stays(true);
        }),
      );
    },
  );
}
