/** The script of the pages for customers. */
import { Effect, Layer, Schema } from "effect";
import { HttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { Confirmer } from "#components/Confirming";
import { PictureRoute } from "#components/Pictures";
import { RegistrarClient } from "#components/RegistrarClient";
import { SessionStanding } from "#components/SessionOver";
import { SharedClient } from "#components/SharedClient";
import { baseOf, container, embedded, http, logging, orStuck, storage, takeOver } from "#components/Start";
import { CustomerVisit } from "#domain/Site";
import { StaffRoute } from "#staff/routes";

import { App } from "./App.ts";
import { CustomerClient } from "./Client.ts";
import { pages } from "./Pages.ts";
import { CustomerRoute } from "./routes.ts";
import { keeping, saying } from "./Tab.ts";
import { load, reworded } from "./Texts.ts";

import "../style/index.css";

const page = Effect.gen(function* () {
  const visit = yield* embedded("visit", CustomerVisit);
  const base = baseOf(visit.site);
  // Some links lead to the other side.
  yield* Effect.sync(() => {
    StaffRoute.setBase(base);
    PictureRoute.setBase(base);
  });
  yield* keeping(visit);

  const catalog = reworded(visit, yield* Effect.promise(load[visit.reading.language]));
  const taken = Effect.gen(function* () {
    const state = yield* embedded("state", Schema.Record(Schema.String, Schema.Unknown));
    const props = Effect.map(Router.props(CustomerRoute), ({ route }) => ({ route, visit, ...catalog }));
    const { route } = yield* props;
    yield* takeOver(pages, route, HtmlHydrate.hydrateEffect(App, props, yield* container, state));
  });
  const clients = Layer.mergeAll(CustomerClient.layer, RegistrarClient.forCustomers, SharedClient.layer).pipe(
    Layer.provide(Layer.effect(HttpClient.HttpClient, Effect.map(HttpClient.HttpClient, saying(visit)))),
    Layer.provide(http(base, catalog.shared.common)),
    Layer.provideMerge(Layer.merge(Confirmer.layer, SessionStanding.layer)),
  );
  return Layer.effectDiscard(taken).pipe(
    Layer.provide([BrowserRouter.layer({ routes: CustomerRoute, base }), clients, storage]),
  );
});

Layer.unwrap(page).pipe(Layer.provide(logging), Layer.launch, orStuck, Effect.runFork);
