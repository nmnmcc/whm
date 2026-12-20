/**
 * The pages. Each is rendered here with what it shows, so that it can be read
 * before any script has run, and the browser goes on from there.
 */
import { Array, Context, DateTime, Duration, Effect, Layer, Option, Record, Schema, String } from "effect";
import { HttpClient, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { KeyValueStore } from "effect/persistence";
import { type Route, Router } from "effect/ui";
import { HtmlServer } from "effect/ui/html";

import { within } from "#components/Leave";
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

import * as Captcha from "../Captcha.ts";
import * as Currencies from "../Currencies.ts";
import * as Identities from "../Identities.ts";
import { escaped } from "../Markup.ts";
import { office } from "../Operation.ts";
import * as Sessions from "../Sessions.ts";
import { Site } from "../Site.ts";
import { Assets } from "./Assets.ts";
import * as Backend from "./Backend.ts";
import * as Icon from "./Icon.ts";
import { policy } from "./Policy.ts";
import { type Preferences, readingOf, remembering } from "./Reader.ts";

const siteOf = (settings: Settings) =>
  Effect.map(
    Effect.all([Currencies.list, Site, Identities.offered]),
    ([currencies, { source, url: address }, signInWith]): SiteView => ({
      url: address.href,
      companyName: settings.companyName,
      companyCountry: settings.companyCountry,
      language: settings.language,
      timeZone: settings.timeZone,
      currencies: Array.map(currencies, ({ code, decimals }) => ({ code, decimals })),
      termsUrl: settings.termsUrl?.href ?? null,
      attachments: { types: settings.attachmentTypes, megabytes: settings.attachmentMegabytes },
      sourceUrl: source.href,
      footerLinks: Array.map(settings.footerLinks, ({ label, url }) => ({ label, url: url.href })),
      registration: settings.registration,
      requiredFields: settings.requiredFields,
      consent: { box: settings.consentBox, text: settings.consentText },
      affiliates: settings.affiliates,
      cancellation: settings.cancellation,
      verification: settings.verifyEmail,
      passwordLength: settings.passwordLength,
      phonePin: settings.phonePin,
      signInWith,
      staffReset: settings.staffReset,
    }),
  );

interface Visit {
  readonly site: SiteView;
  readonly reading: Reading;
  readonly openedAt: DateTime.Utc;
}

interface Page {
  readonly rendered: HtmlServer.Rendered<unknown>;
  /** The visit in JSON, from which the browser makes the same page. */
  readonly visit: string;
}

/** What is known of a page before anything is looked up for it. */
interface Sight<A> {
  readonly route: A;
  readonly isKnown: boolean;
  /** Whether strangers may see it. */
  readonly isOpen: boolean;
  /** Its proper address, if it was asked for by another. */
  readonly moved: string | null;
}

/** What the two sides of whm have in common: the one for customers and visitors, and the other for staff. */
interface Side<A extends { readonly _tag: string }, Viewer, Clients, R> {
  readonly routes: Route.AnyUnion;
  /** The clients for the parts of the API that the pages call. They are the same for everyone. */
  readonly clients: Layer.Layer<Clients, never, HttpClient.HttpClient>;
  readonly look: (url: string) => Option.Option<Sight<A>>;
  /** Who looks. */
  readonly viewer: Effect.Effect<Viewer, never, R>;
  /** How they read, if they are known. */
  readonly preferences: (viewer: Viewer) => Preferences | null;
  /** Where they are sent if a page, whose address is `here`, is not for them. */
  readonly detour: (viewer: Viewer, route: A, here: string) => string | null;
  /** The folder with the script that takes over in the browser. */
  readonly folder: string;
  readonly render: (
    visit: Viewer & Visit,
  ) => Effect.Effect<Page, never, Clients | KeyValueStore.KeyValueStore | Router.Services>;
}

const sightOf =
  <A extends { readonly _tag: string }>(
    routes: {
      readonly resolve: (url: string) => Option.Option<Route.Resolved<A>>;
      readonly print: (route: A) => string;
    },
    isOpen: (route: A) => boolean,
  ) =>
  (url: string): Option.Option<Sight<A>> =>
    Option.map(routes.resolve(url), ({ invalid, notFound, redirected, route }) => ({
      route,
      isKnown: !notFound,
      isOpen: isOpen(route),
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
      return `<link rel="alternate" hreflang="${language}" href="${escaped(other.href)}">`;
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

/** What was asked for, with the path that the installation has on its host. The router has taken that off. */
const asked = ({ pathname }: URL, request: HttpServerRequest.HttpServerRequest) =>
  `${pathname}${String.slice(1)(request.url)}`;

/** What one page has for itself. It reads what the browser keeps only when it has arrived there. */
const own = (routes: Route.AnyUnion, url: string) =>
  Layer.merge(Router.static({ routes, url }), KeyValueStore.layerMemory);

const answerOf = <A extends { readonly _tag: string }, Viewer, Clients, R>(
  side: Side<A, Viewer, Clients, R>,
  clients: Context.Context<Clients>,
) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const { url } = yield* Site;
    const here = asked(url, request);
    const sight = side.look(here);
    if (Option.isNone(sight)) return notFound;
    const { isKnown, isOpen, moved, route } = sight.value;
    if (moved !== null) return yield* remembering(request, elsewhere(moved, 302));

    const viewer = yield* side.viewer;
    const detour = side.detour(viewer, route, here);
    if (detour !== null) return elsewhere(detour, 303);

    const { settings } = yield* office;
    const reading = readingOf(request, settings, side.preferences(viewer));
    const visit = { ...viewer, site: yield* siteOf(settings), reading, openedAt: yield* DateTime.now };
    const services = Context.merge(clients, yield* Layer.build(own(side.routes, here)));
    const { made: shown, status } = yield* Backend.inTheNameOf(
      request,
      Effect.provideContext(side.render(visit), services),
    );
    const { failures, model } = shown.rendered;
    yield* Effect.forEach(failures, ({ cause, path }) => Effect.logError(`A part of a page failed: ${path}`, cause), {
      discard: true,
    });
    const { tags, vite } = yield* Assets;
    const wanted = [`/${route._tag}.ts`, `/${reading.language}/${side.folder}/index.ts`];
    const head = [
      tags(`${side.folder}/main.ts`, (source) => Array.some(wanted, (end) => String.endsWith(end)(source))),
      isOpen && isKnown ? alternates(new URL(here, url)) : "",
      Icon.tag(url),
    ];
    const response = HttpServerResponse.text(documentOf(shown, Array.join(head, "")), {
      status: model === undefined ? 500 : isKnown ? status : 404,
      contentType: "text/html; charset=utf-8",
      headers: {
        "cache-control": "no-store",
        "content-language": reading.language,
        "content-security-policy": policy(vite, yield* Captcha.kind),
        vary: "accept-language, cookie",
      },
    });
    return yield* remembering(request, response);
  });

/** Answers requests for the pages of a side. */
const answer = <A extends { readonly _tag: string }, Viewer, Clients, R>(side: Side<A, Viewer, Clients, R>) =>
  Backend.client.pipe(
    Effect.flatMap((client) => Layer.build(Layer.provide(side.clients, Layer.succeed(HttpClient.HttpClient, client)))),
    Effect.map((clients) => answerOf(side, clients)),
  );

const encodeCustomerVisit = Schema.encodeEffect(Schema.fromJsonString(Schema.toCodecJson(CustomerVisit)));

const encodeStaffVisit = Schema.encodeEffect(Schema.fromJsonString(Schema.toCodecJson(StaffVisit)));

const { CustomerRoute } = Customer;
const { StaffRoute } = Staff;

/**
 * A page asks nobody but the database here, so that everything on it comes. If
 * that takes long, half a page would not help: it would be shown to others.
 */
const whole = { budget: Duration.infinity };

/** The texts of a side in every language. Here they are all in memory. */
const inMemory = <A>(load: Readonly<Record<Language, () => Promise<A>>>) =>
  Effect.all(Record.map(load, (catalog) => Effect.promise(catalog)));

const preloaded = (pages: Readonly<Record<string, { readonly preload: () => Promise<unknown> }>>) =>
  Effect.forEach(Record.values(pages), (page) => Effect.promise(() => page.preload()), { discard: true });

const customers = Effect.flatMap(Effect.tap(inMemory(CustomerTexts.load), preloaded(customerPages)), (catalogs) =>
  answer({
    look: sightOf(CustomerRoute, Customer.isOpen),
    routes: CustomerRoute,
    clients: Layer.merge(CustomerClient.layer, SharedClient.layer),
    viewer: Effect.gen(function* () {
      const token = yield* HttpApiBuilder.securityDecode(customerCookie);
      return {
        person: Option.getOrNull(yield* Sessions.userOf(token)),
        session: Option.getOrNull(yield* Sessions.customerOf(token)),
      };
    }),
    preferences: ({ person, session }) => session ?? person,
    detour: ({ person, session }, route: Customer.CustomerRoute, here) => {
      const home = CustomerRoute.Home.href();
      if (person === null && session === null) {
        return Customer.isOpen(route) ? null : CustomerRoute.SignIn.href({ search: { next: here } });
      }
      // Staff who act for a customer are not that person.
      if (Customer.isEntrance(route) || (person === null && Customer.isPersonal(route))) return home;
      if (person?.needsSecondStep === true && route._tag !== "Security") {
        return Customer.needsChoice(route) || Customer.isPersonal(route) ? CustomerRoute.Security.href() : null;
      }
      if (session !== null || !Customer.needsChoice(route)) return null;
      return CustomerRoute.Accounts.href({ search: here === home ? {} : { next: here } });
    },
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
          whole,
        ),
        visit: Effect.orDie(encodeCustomerVisit(visit)),
      }),
  }),
);

const staff = Effect.flatMap(Effect.tap(inMemory(StaffTexts.load), preloaded(staffPages)), (catalogs) =>
  answer({
    look: sightOf(StaffRoute, Staff.isOpen),
    routes: StaffRoute,
    clients: Layer.merge(StaffClient.layer, SharedClient.layer),
    viewer: HttpApiBuilder.securityDecode(staffCookie).pipe(
      Effect.flatMap(Sessions.staffOf),
      Effect.map((found) => ({ session: Option.getOrNull(found) })),
    ),
    preferences: ({ session }) => session,
    detour: ({ session }, route: Staff.StaffRoute, here) =>
      session === null
        ? Staff.isOpen(route)
          ? null
          : StaffRoute.SignIn.href({ search: { next: here } })
        : session.needsSecondStep && route._tag !== "Security"
          ? StaffRoute.Security.href()
          : Staff.isEntrance(route)
            ? StaffRoute.Overview.href()
            : null,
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
          whole,
        ),
        visit: Effect.orDie(encodeStaffVisit(visit)),
      }),
  }),
);

/** Their addresses let in whoever has them, so the log does not say them. */
const { ChoosePassword, Enter, Invitation, Unsubscribe, VerifyEmail } = CustomerRoute.routes;
const secrets = [ChoosePassword, Enter, Invitation, Unsubscribe, VerifyEmail];

export const layer = HttpRouter.use((router) =>
  Effect.gen(function* () {
    const forCustomers = yield* customers;
    yield* router.add("GET", "/*", forCustomers);
    yield* Effect.forEach(secrets, ({ path }) => router.add("GET", path, forCustomers, { redactedParams: ["token"] }));
    const forStaff = yield* staff;
    yield* router.add("GET", "/admin", forStaff);
    yield* router.add("GET", "/admin/*", forStaff);
    // A form was sent before the script of the page ran. Its page comes again.
    const { url } = yield* Site;
    yield* router.add("POST", "/*", (request) => Effect.succeed(elsewhere(within(asked(url, request), "/"), 303)));
  }),
);
