/** The pages for customers and visitors, with what stands around each of them. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Head, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Address from "#components/Address";
import { Languages } from "#components/Languages";
import { Leave } from "#components/Leave";
import { Rights } from "#components/Rights";
import { SignOut } from "#components/SignOut";
import { catalog, Words } from "#components/Words";
import { CustomerVisit } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import type { SharedMessages } from "#localization/Messages";
import { StaffRoute } from "#staff/routes";

import * as Basket from "./Basket.ts";
import { CartLink } from "./CartLink.ts";
import { commands } from "./Client.ts";
import * as Navigation from "./Navigation.ts";
import { show } from "./Pages.ts";
import { CustomerRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

class AskForLink extends UiHttpApi.CommandService<AskForLink>()("customer/AskForLink", {
  ...commands,
  group: "self",
  endpoint: "requestVerification",
}) {}
const SendAgain = Action.make("SendAgain", Schema.Null, { command: AskForLink, args: () => ({}) });

const Message = UiSchema.TaggedEnum({
  ChangedRoute: { route: CustomerRoute },
  SignedOut: {},
  StoppedActing: {},
  SentLink: {},
});

const Frame = Html.component({
  name: "App",
  props: Schema.Struct({
    route: CustomerRoute,
    visit: CustomerVisit,
    shared: catalog<SharedMessages>(),
    texts: catalog<CustomerTexts>(),
  }),
  model: Schema.Struct({ route: CustomerRoute, hasSentLink: Schema.Boolean }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: ($) => ({ route: $.props.route, hasSentLink: false }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
    SignedOut: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)),
    StoppedActing: ($) => {
      const { session } = $.reads.visit;
      const to =
        session === null ? StaffRoute.Customers.href() : StaffRoute.Customer.href({ params: { id: session.id } });
      return $.run(Leave.make({ to }).pipe(Command.asNoop));
    },
    SentLink: ($) => $.evolve({ hasSentLink: true }),
  },
  subscriptions: ({ model }) => [
    Router.subscription(CustomerRoute, model.route, (route) => Message.ChangedRoute({ route })),
  ],
  view: (h, { hasSentLink, route }) => {
    const { texts, visit, words } = h.reads;
    const { person, session, site } = visit;
    const { common } = words.messages;
    const { frame, titles } = texts;
    const places = session === null ? [] : Navigation.placesFor(session, site, route);
    const here = Option.getOrNull(Array.findFirst(places, ({ isCurrent }) => isCurrent));

    return h.div.class("app").children(
      h.a.class("skip").attr("href", "#content").children(common.skip),
      h.header.class("top").children(
        h.div(
          h.a.class("brand").attr("href", CustomerRoute.Home.href()).children(site.companyName),
          h.nav.attr("aria-label", common.menu).children(
            ...Array.map(places, ({ area, href, isCurrent }) =>
              h.a
                .key(area)
                .attrs({ href, "aria-current": isCurrent ? "true" : undefined })
                .children(frame.areas[area]),
            ),
            ...Array.map(session === null ? Navigation.open : Array.take(Navigation.open, 1), ({ href, tag }) =>
              h.a
                .key(tag)
                .attrs({ href: href(), "aria-current": route._tag === tag ? "page" : undefined })
                .children(titles[tag]),
            ),
          ),
          h.div.class("last row").children(
            CartLink(h, { props: { isCurrent: route._tag === "Cart" } }),
            session === null &&
              person === null &&
              h.a.class("button").attr("href", CustomerRoute.SignIn.href()).children(common.signIn),
            person !== null &&
              person.accounts > 1 &&
              h.a
                .class("button button-plain")
                .attr("href", CustomerRoute.Accounts.href())
                .children(frame.switchAccount),
            person !== null &&
              SignOut(h, {
                props: { subject: "customer", label: common.signOut, look: "plain" },
                onEmit: { Done: () => Message.SignedOut() },
              }),
          ),
        ),
      ),
      h.main
        .class("content stack")
        .id("content")
        .children(
          session?.as._tag === "Staff" &&
            h.div.class("notice notice-warn row").children(
              h.p(frame.acting(session.as.name, session.name)),
              SignOut(h, {
                props: { subject: "customer", label: frame.stopActing },
                onEmit: { Done: () => Message.StoppedActing() },
              }),
            ),
          person !== null &&
            site.verification &&
            !person.isVerified &&
            route._tag !== "VerifyEmail" &&
            h.div
              .class("notice notice-warn row")
              .attr("role", "status")
              .children(
                h.p(hasSentLink ? frame.sent : frame.unverified),
                !hasSentLink &&
                  SendAgain(h, {
                    props: { subject: null, label: frame.sendAgain },
                    onEmit: { Done: () => Message.SentLink() },
                  }),
              ),
          here !== null &&
            here.entries.length > 1 &&
            h.nav
              .class("tabs")
              .attr("aria-label", frame.areas[here.area])
              .children(
                Array.map(here.entries, ({ href, tag }) =>
                  h.a
                    .key(tag)
                    .attrs({ href: href(), "aria-current": route._tag === tag ? "page" : undefined })
                    .children(titles[tag]),
                ),
              ),
          show(h, words, route),
        ),
      h.footer
        .class("foot")
        .children(
          h.div(
            h.div
              .class("row")
              .children(
                session !== null &&
                  Array.map(Array.drop(Navigation.open, 2), ({ href, tag }) =>
                    h.a.key(tag).attr("href", href()).children(titles[tag]),
                  ),
                site.termsUrl !== null && h.a.attr("href", site.termsUrl).children(frame.terms),
                ...Array.map(site.footerLinks, ({ label, url }) =>
                  h.a.key(url).attr("href", url).children(words.translate(label)),
                ),
                h.a.attr("href", site.sourceUrl).children(common.source),
              ),
            session === null && person === null && Languages(h, words, CustomerRoute.print(route)),
          ),
        ),
    );
  },
  head: ({ props: { visit } }) => [
    Head.titleTemplate((title) => `${title} · ${visit.site.companyName}`),
    HtmlHead.lang(visit.reading.language),
  ],
});

/** The page with all that its parts read: the texts, the installation, and who looks at it. */
export const App = Component.provide(Frame, [
  {
    provider: Words,
    props: ({ shared, visit: { openedAt, reading, site } }) => ({ messages: shared, openedAt, reading, site }),
  },
  { provider: Texts, props: ({ texts }) => ({ texts }) },
  { provider: Visit, props: ({ visit }) => visit },
  Rights,
  Basket.Basket,
  Basket.layer,
  Address.layer,
  AskForLink.layer,
]);
