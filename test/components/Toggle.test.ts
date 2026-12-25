import { layer } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { Failure } from "#components/Failure";
import { Telling } from "#components/Frame";
import * as GoingOn from "#components/GoingOn";
import { Rights } from "#components/Rights";
import * as Toggle from "#components/Toggle";
import { Undo } from "#components/Undo";
import { Words } from "#components/Words";

import { reader, router } from "../support/reader.ts";

class Turn extends Command.Service<Turn>()("test/Turn", {
  args: { isOn: Schema.Boolean },
  success: Schema.Void,
  error: Failure,
}) {}
const Light = Toggle.make("Light", Schema.Null, (_, isOn) => Turn.make({ isOn }));

const Message = UiSchema.TaggedEnum({ Came: { isOn: Schema.Boolean } });

/** A page whose buttons stand for what comes from the server. */
const Page = Component.provide(
  Html.component({
    name: "Page",
    props: Schema.Struct({}),
    model: Schema.Struct({ isOn: Schema.Boolean }),
    message: Message,
    reads: { words: Words },
  }).make({
    init: () => ({ isOn: false }),
    update: { Came: (_, { isOn }) => ({ isOn }) },
    view: (h, { isOn }) =>
      Telling(h, h.reads.words, () =>
        h.main(
          Light(h, { props: { subject: null, id: "light", isOn, label: "Licht", told: { on: "An", off: "Aus" } } }),
          h.button.on("click", Message.Came({ isOn: true })).children("on"),
          h.button.on("click", Message.Came({ isOn: false })).children("off"),
        ),
      ),
  }),
  [{ provider: Words, props: () => reader }, Rights, GoingOn.layer, Undo.layer],
);

const light = HtmlLocator.role("switch", { name: "Licht" });
const comes = (name: "off" | "on") => HtmlLocator.role("button", { name });

const services = Layer.mergeAll(
  Turn.toLayer(() => Effect.void),
  router,
);

layer(services.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })("A switch", (test) => {
  test.effect("stays as it was last pressed while the server still tells of an earlier press", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, {});
      yield* play.click(light);
      yield* play.click(light);
      yield* play.expect(light).toBeChecked(false);
      yield* play.click(comes("on"));
      yield* play.expect(light).toBeChecked(false);
      yield* play.click(comes("off"));
      yield* play.expect(light).toBeChecked(false);
      // Once both agree, it follows the server again.
      yield* play.click(comes("on"));
      yield* play.expect(light).toBeChecked();
    }),
  );
});
