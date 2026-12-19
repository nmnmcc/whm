/** The script of the pages for staff. */
import { Effect, Layer, Schema } from "effect";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { SharedClient } from "#components/SharedClient";
import { container, embedded, http, replaceWhenOutdated, tellTimeZone } from "#components/Start";
import { StaffVisit } from "#domain/Site";

import { App } from "./App.ts";
import { StaffClient } from "./Client.ts";
import { StaffRoute } from "./routes.ts";
import { load } from "./Texts.ts";

import "../style/index.css";

const page = Layer.effectDiscard(
  Effect.gen(function* () {
    const visit = yield* embedded("visit", StaffVisit);
    const state = yield* embedded("state", Schema.Record(Schema.String, Schema.Unknown));
    const catalog = yield* Effect.promise(load[visit.reading.language]);
    const props = Effect.map(Router.props(StaffRoute), ({ route }) => ({ route, visit, ...catalog }));
    yield* replaceWhenOutdated(yield* HtmlHydrate.hydrateEffect(App, props, yield* container, state));
  }),
);

const clients = Layer.mergeAll(StaffClient.layer, SharedClient.layer).pipe(Layer.provide(http));

page.pipe(
  Layer.provide([BrowserRouter.layer({ routes: StaffRoute }), clients]),
  Layer.merge(Layer.effectDiscard(tellTimeZone)),
  Layer.launch,
  Effect.runFork,
);
