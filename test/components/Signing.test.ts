/** What the page of a domain shows of its keys, however those of the registry and of the name servers fit together. */
import { layer } from "@effect/vitest";
import { Array, Effect, Layer, Schema, String } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { Signing } from "#components/domain/Signing";
import { Telling } from "#components/Frame";
import * as GoingOn from "#components/GoingOn";
import { RegistrarClient } from "#components/RegistrarClient";
import { Rights } from "#components/Rights";
import { Undo } from "#components/Undo";
import { Words } from "#components/Words";
import { DomainId } from "#domain/Ids";
import { Signing as Keys, SigningKey } from "#domain/Signing";

import { reader, router } from "../support/reader.ts";

const id = DomainId.make("0198f000-0000-7000-8000-000000000001");
const keyWith = (keyTag: number, digit: string) =>
  SigningKey.make({ keyTag, algorithm: 13, digestType: 2, digest: String.repeat(64)(digit) });
const [old, next] = [keyWith(41_702, "A"), keyWith(1024, "B")];

const Page = Component.provide(
  Html.component({ name: "Page", model: Schema.Null, message: Schema.Never, reads: { words: Words } }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => Telling(h, h.reads.words, null, () => h.main(Signing(h, { props: { id } }))),
  }),
  [{ provider: Words, props: () => reader }, Rights, GoingOn.layer, Undo.layer],
);

/** Answers whatever it is asked with these keys. */
const serverWith = (keys: Keys) =>
  RegistrarClient.forCustomers.pipe(
    Layer.provide(
      Layer.effect(
        HttpClient.HttpClient,
        Effect.map(Schema.encodeEffect(Keys)(keys), (body) =>
          HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(body)))).pipe(
            HttpClient.mapRequest(HttpClientRequest.prependUrl("https://billing.example")),
          ),
        ),
      ),
    ),
  );

layer(Layer.mergeAll(router, TestHost.layer({ flush: "queued" })), { buildPerTest: true })(
  "The keys of a domain",
  (test) => {
    const { registered, published, renew, state } = reader.messages.registry.signing;
    test.effect.each([
      ["on", { registered: [old], published: [old] }, [registered]],
      // The name servers change their key, and sign with both for a while.
      ["on", { registered: [old], published: [old, next] }, [registered, published, renew]],
      ["broken", { registered: [old], published: [next] }, [registered, published, renew]],
      ["off", { registered: [], published: [next] }, [published]],
      ["silent", { registered: [old], published: null }, [registered]],
      ["silent", { registered: [], published: null }, []],
      ["unsigned", { registered: [], published: [] }, []],
    ] as const)("are %s with %o", ([expected, keys, shown]) =>
      Effect.gen(function* () {
        // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Each time the registrar answers something else.
        const play = yield* HtmlPlay.make(Page, {}).pipe(Effect.provide(serverWith(keys)));
        yield* TestClock.adjust("1 second");
        yield* play.expect(Locator.text(state[expected])).toHaveCount(1);
        yield* Effect.forEach([registered, published, renew], (text) =>
          play.expect(Locator.text(text)).toHaveCount(Array.contains<string>(shown, text) ? 1 : 0),
        );
      }),
    );
  },
);
