import { layer } from "@effect/vitest";
import { Array, Effect, Layer, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { Effects } from "#components/Effects";
import { Words } from "#components/Words";

import { reader, router } from "../support/reader.ts";

const EffectsPage = Component.provide(
  Html.component({
    name: "EffectsPage",
    props: Schema.Struct({ count: Schema.Int }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { words: Words },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      h.main(
        Effects(
          h,
          h.reads.words,
          Array.makeBy(h.props.count, (place) => ({ icon: "mail" as const, name: `Mail ${place + 1}`, end: "1" })),
        ),
      ),
  }),
  [{ provider: Words, props: () => reader }],
);

layer(router.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })(
  "What follows from something",
  (test) => {
    test.effect("is told in three lines, and more of it is counted", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(EffectsPage, { count: 5 });
        yield* play.expect(HtmlLocator.role("listitem")).toHaveCount(3);
        yield* play.expect(Locator.text("2 weitere")).toHaveCount(1);
      }),
    );

    test.effect("is told whole if it is no more than that", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(EffectsPage, { count: 3 });
        yield* play.expect(HtmlLocator.role("listitem")).toHaveCount(3);
        yield* play.expect(Locator.text("0 weitere", { exact: false })).toHaveCount(0);
      }),
    );
  },
);
