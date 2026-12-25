import { layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { LookFacts } from "#components/HostedLook";
import { Words } from "#components/Words";
import { DomainLook } from "#domain/Hosted";
import { HostName } from "#domain/Text";

import { reader, router } from "../support/reader.ts";

const LookPage = Component.provide(
  Html.component({
    name: "LookPage",
    props: Schema.Struct({ look: DomainLook }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { words: Words },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.main(LookFacts(h, h.reads.words, h.props.look, h.p("Enter these name servers."))),
  }),
  [{ provider: Words, props: () => reader }],
);

/** A certificate that ended long ago. */
const look: DomainLook = {
  checkedAt: DateTime.makeUnsafe("2026-03-01T03:00:00Z"),
  addresses: ["198.51.100.7"],
  nameservers: [HostName.make("ns1.example.org")],
  certificate: {
    _tag: "Shown",
    issuer: "Let's Encrypt",
    validUntil: DateTime.makeUnsafe("2026-02-14T10:00:00Z"),
    problem: null,
  },
  certificateState: "invalid",
  leading: null,
};

const issuer = Locator.text("Let's Encrypt");
const end = Locator.text("14.02.2026, 11:00");
const remedy = Locator.text("Enter these name servers.", { exact: false });
const warning = Locator.text("Zertifikat für Browser nicht vertrauenswürdig", { exact: false });

layer(router.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })(
  "What was seen of a domain",
  (test) => {
    test.effect("is its certificate with its end, without a warning where no website is expected", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(LookPage, { look });
        yield* play.expect(issuer).toHaveCount(1);
        yield* play.expect(end).toHaveCount(1);
        yield* play.expect(remedy).toHaveCount(0);
        yield* play.expect(warning).toHaveCount(0);
      }),
    );

    test.effect("comes with what helps if it should lead here", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(LookPage, { look: { ...look, leading: "elsewhere" } });
        yield* play.expect(remedy).toHaveCount(1);
        yield* play.expect(warning).toHaveCount(1);
      }),
    );
  },
);
