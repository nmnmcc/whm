/** The script of the pages for staff. */
import { Effect, Layer, Schema } from "effect";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { Confirmer } from "#components/Confirming";
import { PictureRoute } from "#components/Pictures";
import { RegistrarClient } from "#components/RegistrarClient";
import { SessionStanding } from "#components/SessionOver";
import { SharedClient } from "#components/SharedClient";
import { baseOf, container, embedded, http, logging, orStuck, storage, takeOver } from "#components/Start";
import { CustomerRoute } from "#customer/routes";
import { StaffVisit } from "#domain/Site";

import { App } from "./App.ts";
import { StaffClient } from "./Client.ts";
import { pages } from "./Pages.ts";
import { StaffRoute } from "./routes.ts";
import { load } from "./Texts.ts";

import "../style/index.css";

const page = Effect.gen(function* () {
  const visit = yield* embedded("visit", StaffVisit);
  const base = baseOf(visit.site);
  // Some links lead to the other side.
  yield* Effect.sync(() => {
    CustomerRoute.setBase(base);
    PictureRoute.setBase(base);
  });

  const catalog = yield* Effect.promise(load[visit.reading.language]);
  const taken = Effect.gen(function* () {
    const state = yield* embedded("state", Schema.Record(Schema.String, Schema.Unknown));
    const props = Effect.map(Router.props(StaffRoute), ({ route }) => ({ route, visit, ...catalog }));
    const { route } = yield* props;
    yield* takeOver(pages, route, HtmlHydrate.hydrateEffect(App, props, yield* container, state));
  });
  const clients = Layer.mergeAll(StaffClient.layer, RegistrarClient.forStaff, SharedClient.layer).pipe(
    Layer.provide(http(base, catalog.shared.common)),
    Layer.provideMerge(Layer.merge(Confirmer.layer, SessionStanding.layer)),
  );
  return Layer.effectDiscard(taken).pipe(
    Layer.provide([BrowserRouter.layer({ routes: StaffRoute, base }), clients, storage]),
  );
});

Layer.unwrap(page).pipe(Layer.provide(logging), Layer.launch, orStuck, Effect.runFork);
