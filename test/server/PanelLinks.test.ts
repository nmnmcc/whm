import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Layer, Option, Redacted, Ref, Schema } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";

import type { PanelLink } from "#domain/PanelLinks";
import * as Panels from "#server/http/Panels";
import { inquiry, operation } from "#server/Operation";
import * as Settings from "#server/Settings";

import * as World from "../support/world.ts";

const Answer = Schema.Struct({ redirect_url: Schema.String });
const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** Follows a link as cPanel does, which shows the token of the link to wsctl. */
const follow = Effect.fnUntraced(function* (body: string, type = "application/x-www-form-urlencoded") {
  const answer = yield* HttpRouter.toHttpEffect(Panels.layer);
  const request = HttpServerRequest.fromWeb(
    new Request("https://my.example/panel/entrance", { method: "POST", body, headers: { "content-type": type } }),
  );
  const response = HttpServerResponse.toWeb(
    yield* Effect.provideService(answer, HttpServerRequest.HttpServerRequest, request),
  );
  if (response.status !== 200) return Option.none();
  const { redirect_url } = yield* Effect.flatMap(
    Effect.promise(() => response.json()),
    Schema.decodeUnknownEffect(Answer),
  );
  return Option.some(new URL(redirect_url));
});

const asked = (token: Redacted.Redacted) =>
  follow(
    new URLSearchParams({
      app: "billing_invoices",
      token: Redacted.value(token),
      user: "x",
      subscriber_unique_id: "y",
    }).toString(),
  );

const chosen: ReadonlyArray<PanelLink> = [
  { page: "invoices", name: {} },
  { page: "upgrade", name: { de: "Mehr Platz" } },
];

/** The links that the panel shows in the one account that there is. */
const shown = Effect.gen(function* () {
  const { accounts } = yield* World.Outside;
  const [account] = HashMap.toValues(yield* Ref.get(accounts));
  return account?.links ?? [];
});

/** A service of a customer who speaks German, set up while the operator has chosen links. */
const linked = Effect.gen(function* () {
  yield* World.setRules({ panelLinks: chosen });
  const product = yield* World.addProduct({ prices: { monthly: 1000 } });
  const { id } = yield* World.addCustomer("Lena Schmidt", { language: "de" });
  return yield* World.running(id, product);
});

layer(Layer.merge(World.layer, HttpServer.layerServices), { buildPerTest: true })("Links in panels", (test) => {
  test.effect("are named in the language of the owner, as the operator chose them", () =>
    Effect.gen(function* () {
      const service = yield* linked;
      const links = yield* shown;
      assert.deepStrictEqual(
        Array.map(links, ({ kind, label, name, page }) => [name, kind, label, page.href]),
        [
          ["invoices", "billing", "Rechnungen", "https://my.example/invoices"],
          ["upgrade", "upgrade", "Mehr Platz", `https://my.example/services/${service.id}/plan`],
        ],
      );
      assert.strictEqual(links[0]?.entrance.href, "https://my.example/panel/entrance");
    }),
  );

  test.effect("sign the owner in only where links that sign in are allowed", () =>
    Effect.gen(function* () {
      const service = yield* linked;
      const [invoices, upgrade] = yield* shown;
      assert.isDefined(invoices);
      assert.isDefined(upgrade);
      assert.deepStrictEqual(
        Option.map(yield* asked(invoices.token), ({ href }) => href),
        Option.some(`https://my.example/invoices?account=${service.customerId}`),
      );
      assert.isTrue(Option.isNone(yield* asked(Redacted.make("guessed"))));

      yield* World.setRules({ panelLinks: chosen, entryLinks: true });
      const body = yield* toJson({ token: Redacted.value(upgrade.token) });
      const entered = yield* Effect.fromOption(yield* follow(body, "application/json"));
      assert.match(entered.pathname, /^\/enter\//);
      assert.strictEqual(entered.searchParams.get("next"), `/services/${service.id}/plan`);
    }),
  );

  test.effect("change in every account when the operator changes them, and those from before lead nowhere", () =>
    Effect.gen(function* () {
      yield* linked;
      const [before] = yield* shown;
      assert.isDefined(before);
      const settings = yield* inquiry(Settings.view);
      yield* operation(Settings.save({ ...settings, panelLinks: [{ page: "newTicket", name: { en: "Ask us" } }] }));
      yield* World.work;
      assert.deepStrictEqual(
        Array.map(yield* shown, ({ label }) => label),
        ["Support kontaktieren"],
      );
      assert.isTrue(Option.isNone(yield* asked(before.token)));
    }),
  );
});
