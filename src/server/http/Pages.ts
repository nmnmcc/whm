/**
 * The pages. Each is rendered here with what it shows, so that it can be read
 * before any script has run, and the browser goes on from there.
 */
import { Array, DateTime, Effect, Layer, Option, Record, Schema, String } from "effect";
import { HttpClient, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { type Route, Router } from "effect/ui";
import { HtmlServer } from "effect/ui/html";

import { SharedClient } from "#components/SharedClient";
import { App } from "#customer/App";
import { CustomerClient } from "#customer/Client";
import { pages as customerPages } from "#customer/Pages";
import * as Customer from "#customer/routes";
import * as CustomerTexts from "#customer/Texts";
import { customerCookie, staffCookie } from "#domain/api/Access";
import { Language } from "#domain/Language";
import type { Settings } from "#domain/Settings";
import { CustomerVisit, type Reading, type SiteView, StaffVisit } from "#domain/Site";
import { App as StaffApp } from "#staff/App";
import { StaffClient } from "#staff/Client";
import { pages as staffPages } from "#staff/Pages";
import * as Staff from "#staff/routes";
import * as StaffTexts from "#staff/Texts";

import * as Currencies from "../Currencies.ts";
import { office } from "../Operation.ts";
import * as Sessions from "../Sessions.ts";
import { Site } from "../Site.ts";
import { Assets } from "./Assets.ts";
import { clientFor } from "./Backend.ts";
import { type Preferences, readingOf, remembering } from "./Reader.ts";

const siteOf = (settings: Settings) =>
  Effect.map(Currencies.list, (currencies): SiteView => ({
    companyName: settings.companyName,
    companyCountry: settings.companyCountry,
    language: settings.language,
    timeZone: settings.timeZone,
    currencies: Array.map(currencies, ({ code, decimals }) => ({ code, decimals })),
    termsUrl: settings.termsUrl?.href ?? null,
    footerLinks: Array.map(settings.footerLinks, ({ label, url }) => ({ label, url: url.href })),
    registration: settings.registration,
    affiliates: settings.affiliates,
    cancellation: settings.cancellation,
  }));

interface Visit<Session> {
  readonly site: SiteView;
  readonly reading: Reading;
  readonly openedAt: DateTime.Utc;
  readonly session: Session | null;
}

interface Page {
  readonly rendered: HtmlServer.Rendered<unknown>;
  /** The visit in JSON, from which the browser makes the same page. */
  readonly visit: string;
}

/** What is known of a page before anything is looked up for it. */
interface Sight {
  readonly page: string;
  readonly isKnown: boolean;
  /** Whether strangers may see it, and whether it is for them alone. */
  readonly isOpen: boolean;
  readonly isEntrance: boolean;
  /** Its proper address, if it was asked for by another. */
  readonly moved: string | null;
}

/** What the two sides of whm have in common: the one for customers and visitors, and the other for staff. */
interface Side<Session, Clients, R> {
  readonly routes: Route.AnyUnion;
  /** The clients for the parts of the API that the pages call. */
  readonly clients: Layer.Layer<Clients, never, HttpClient.HttpClient>;
  readonly look: (url: string) => Option.Option<Sight>;
  /** Who is signed in. */
  readonly session: Effect.Effect<Option.Option<Session>, never, R>;
  /** Where someone signs in who wants to go to `next`, and where they are sent who did already. */
  readonly signIn: (next: string) => string;
  readonly home: string;
  /** The folder with the script that takes over in the browser. */
  readonly folder: string;
  readonly render: (visit: Visit<Session>) => Effect.Effect<Page, never, Clients | Router.Services>;
}

const sightOf =
  <A extends { readonly _tag: string }>(
    routes: {
      readonly resolve: (url: string) => Option.Option<Route.Resolved<A>>;
      readonly print: (route: A) => string;
    },
    of: Readonly<Record<"isEntrance" | "isOpen", (route: A) => boolean>>,
  ) =>
  (url: string): Option.Option<Sight> =>
    Option.map(routes.resolve(url), ({ invalid, notFound, redirected, route }) => ({
      page: route._tag,
      isKnown: !notFound,
      isOpen: of.isOpen(route),
      isEntrance: of.isEntrance(route),
      moved: redirected || invalid.length > 0 ? routes.print(route) : null,
    }));

/** JSON within a script. Nothing in it can end the script. */
const inScript = (id: string, json: string): string =>
  `<script type="application/json" id="${id}">${String.replaceAll("<", "\\u003c")(json)}</script>`;

/** Tells search engines where a page is in each language. */
const alternates = (url: URL): string =>
  Array.join(
    Array.map(Language.literals, (language) => {
      const other = new URL(url);
      other.searchParams.set("language", language);
      return `<link rel="alternate" hreflang="${language}" href="${String.replaceAll("&", "&amp;")(other.href)}">`;
    }),
    "",
  );

const documentOf = ({ rendered, visit }: Page, head: string): string =>
  Array.join(
    [
      `<!doctype html><html ${rendered.htmlAttributes}><head><meta charset="utf-8">`,
      `<meta name="viewport" content="width=device-width, initial-scale=1">`,
      rendered.head,
      head,
      `</head><body ${rendered.bodyAttributes}><div id="app">${rendered.html}</div>`,
      inScript("visit", visit),
      inScript("state", HtmlServer.serializeState(rendered.state)),
      `</body></html>`,
    ],
    "",
  );

/** Where else a browser is sent. What answers the address depends on who asks. */
const elsewhere = (to: string, status: 302 | 303) =>
  HttpServerResponse.redirect(to, { status, headers: { "cache-control": "no-store" } });

const notFound = HttpServerResponse.text("Not found", { status: 404 });

const answer = <Session extends Preferences, Clients, R>(side: Side<Session, Clients, R>) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const sight = side.look(request.url);
    if (Option.isNone(sight)) return notFound;
    const { isEntrance, isKnown, isOpen, moved, page } = sight.value;
    if (moved !== null) return yield* remembering(request, elsewhere(moved, 302));

    const session = Option.getOrNull(yield* side.session);
    if (session === null && !isOpen) return elsewhere(side.signIn(request.url), 303);
    if (session !== null && isEntrance) return elsewhere(side.home, 303);

    const { settings } = yield* office;
    const reading = readingOf(request, settings, session);
    const { client, status } = yield* clientFor(request);
    const services = yield* Layer.build(
      Layer.mergeAll(
        Layer.provide(side.clients, Layer.succeed(HttpClient.HttpClient, client)),
        Router.static({ routes: side.routes, url: request.url }),
      ),
    );
    const visit = { site: yield* siteOf(settings), reading, openedAt: yield* DateTime.now, session };
    const shown = yield* Effect.provideContext(side.render(visit), services);
    const { failures, model } = shown.rendered;
    yield* Effect.forEach(failures, ({ cause, path }) => Effect.logError(`A part of a page failed: ${path}`, cause), {
      discard: true,
    });
    const { tags } = yield* Assets;
    const { url } = yield* Site;
    const wanted = [`/${page}.ts`, `/${reading.language}/${side.folder}/index.ts`];
    const head = [
      tags(`${side.folder}/main.ts`, (source) => Array.some(wanted, (end) => String.endsWith(end)(source))),
      isOpen && isKnown ? alternates(new URL(request.url, url)) : "",
    ];
    const response = HttpServerResponse.text(documentOf(shown, Array.join(head, "")), {
      status: model === undefined ? 500 : isKnown ? yield* status : 404,
      contentType: "text/html; charset=utf-8",
      headers: {
        "cache-control": "no-store",
        "content-language": reading.language,
        vary: "accept-language, cookie",
      },
    });
    return yield* remembering(request, response);
  });

const encodeCustomerVisit = Schema.encodeEffect(Schema.fromJsonString(Schema.toCodecJson(CustomerVisit)));

const encodeStaffVisit = Schema.encodeEffect(Schema.fromJsonString(Schema.toCodecJson(StaffVisit)));

const { CustomerRoute } = Customer;
const { StaffRoute } = Staff;

/** The texts of a side in every language. Here they are all in memory. */
const inMemory = <A>(load: Readonly<Record<Language, () => Promise<A>>>) =>
  Effect.all(Record.map(load, (catalog) => Effect.promise(catalog)));

const preloaded = (pages: Readonly<Record<string, { readonly preload: () => Promise<unknown> }>>) =>
  Effect.forEach(Record.values(pages), (page) => Effect.promise(() => page.preload()), { discard: true });

const customers = Effect.map(Effect.tap(inMemory(CustomerTexts.load), preloaded(customerPages)), (catalogs) =>
  answer({
    look: sightOf(CustomerRoute, Customer),
    routes: CustomerRoute,
    clients: Layer.mergeAll(CustomerClient.layer, SharedClient.layer),
    session: Effect.flatMap(HttpApiBuilder.securityDecode(customerCookie), Sessions.customerOf),
    signIn: (next) => CustomerRoute.SignIn.href({ search: { next } }),
    home: CustomerRoute.Services.href(),
    folder: "customer",
    render: (visit: CustomerVisit) =>
      Effect.all({
        rendered: HtmlServer.renderToHtml(
          App,
          Effect.map(Router.props(CustomerRoute), ({ route }) => ({
            route,
            visit,
            ...catalogs[visit.reading.language],
          })),
        ),
        visit: Effect.orDie(encodeCustomerVisit(visit)),
      }),
  }),
);

const staff = Effect.map(Effect.tap(inMemory(StaffTexts.load), preloaded(staffPages)), (catalogs) =>
  answer({
    look: sightOf(StaffRoute, Staff),
    routes: StaffRoute,
    clients: Layer.mergeAll(StaffClient.layer, SharedClient.layer),
    session: Effect.flatMap(HttpApiBuilder.securityDecode(staffCookie), Sessions.staffOf),
    signIn: (next) => StaffRoute.SignIn.href({ search: { next } }),
    home: StaffRoute.Overview.href(),
    folder: "staff",
    render: (visit: StaffVisit) =>
      Effect.all({
        rendered: HtmlServer.renderToHtml(
          StaffApp,
          Effect.map(Router.props(StaffRoute), ({ route }) => ({
            route,
            visit,
            ...catalogs[visit.reading.language],
          })),
        ),
        visit: Effect.orDie(encodeStaffVisit(visit)),
      }),
  }),
);

export const layer = HttpRouter.use((router) =>
  Effect.gen(function* () {
    yield* router.add("GET", "/*", yield* customers);
    const forStaff = yield* staff;
    yield* router.add("GET", "/admin", forStaff);
    yield* router.add("GET", "/admin/*", forStaff);
    // A form was sent before the script of the page ran. Its page comes again.
    yield* router.add("POST", "/*", ({ url }) => Effect.succeed(elsewhere(url, 303)));
  }),
);
