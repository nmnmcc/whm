import { layer } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { Heading } from "#components/Editing";
import { Around } from "#components/Place";
import { Rights } from "#components/Rights";
import { Empty } from "#components/Show";

import { router } from "../support/reader.ts";

const add = { label: "New label", href: "/labels/new" };

const EmptyPage = Component.provide(
  Html.component({ name: "EmptyPage", props: Schema.Struct({}), model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.main(Heading(h, h.h1("Labels"), add), Empty(h, { text: "There is none.", add })),
  }),
  [Rights, Around],
);

layer(router.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })("A list without entries", (test) => {
  test.effect("has the way to the first one, and above it the one to a further one", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(EmptyPage, {});
      yield* play.expect(HtmlLocator.role("link", { name: "New label" })).toHaveCount(2);
    }),
  );
});
