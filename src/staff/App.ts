/** The pages for staff, with what stands around each of them. */
import { Array, Schema } from "effect";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import * as Address from "#components/Address";
import { Languages } from "#components/Languages";
import { Leave } from "#components/Leave";
import { Page } from "#components/Page";
import { Rights } from "#components/Rights";
import { SignOut } from "#components/SignOut";
import { catalog, Words } from "#components/Words";
import { StaffVisit } from "#domain/Site";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import type { SharedMessages } from "#localization/Messages";

import * as Navigation from "./Navigation.ts";
import { show } from "./Pages.ts";
import { StaffRoute, usualOn } from "./routes.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

const Message = UiSchema.TaggedEnum({
  ChangedRoute: { route: StaffRoute },
  ToggledMenu: { isOpen: Schema.Boolean },
  SignedOut: {},
});

const Frame = Html.component({
  name: "App",
  props: Schema.Struct({
    route: StaffRoute,
    visit: StaffVisit,
    shared: catalog<SharedMessages>(),
    texts: catalog<StaffTexts>(),
  }),
  model: Schema.Struct({
    route: StaffRoute,
    /** The menu is folded up where there is no room beside the page. */
    isMenuOpen: Schema.Boolean,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: ($) => ({ route: $.props.route, isMenuOpen: false }),
  update: {
    ChangedRoute: (_, { route }) => ({ route, isMenuOpen: false }),
    ToggledMenu: ($, { isOpen }) => ({ ...$.model, isMenuOpen: isOpen }),
    SignedOut: ($) => $.run(Leave.make({ to: StaffRoute.SignIn.href() }).pipe(Command.asNoop)),
  },
  subscriptions: ({ model }) => [
    Router.subscription(StaffRoute, model.route, (route) => Message.ChangedRoute({ route })),
  ],
  head: ({ props: { visit } }) => [
    Head.titleTemplate((title) => `${title} · ${visit.site.companyName}`),
    HtmlHead.lang(visit.reading.language),
    HtmlHead.meta({ name: "robots", content: "noindex" }),
  ],
  view: (h, { isMenuOpen, route }) => {
    const { texts, visit, words } = h.reads;
    const { session, site } = visit;
    const { common } = words.messages;
    const { frame, titles } = texts;
    const path = StaffRoute.printPath(route);
    const link = (entry: Navigation.Entry) =>
      h.a
        .key(entry.tag)
        .attrs({ href: entry.href(), "aria-current": Navigation.currentFor(entry, path) })
        .children(titles[entry.tag]);
    const skip = h.a.class("skip").attr("href", "#content").children(common.skip);
    const brand = h.a.class("brand").attr("href", StaffRoute.Overview.href()).children(site.companyName);

    if (session === null) {
      return h.div.class("app").children(
        skip,
        h.header.class("top").children(h.div(brand)),
        h.main
          .class("content")
          .id("content")
          .children(show(h, words, route)),
        h.footer
          .class("foot")
          .children(
            h.div(
              h.a.attr("href", site.sourceUrl).children(common.source),
              Languages(h, words, StaffRoute.print(route)),
            ),
          ),
      );
    }
    return h.div.class("office").children(
      skip,
      h.header.class("side").children(
        brand,
        h.details
          .class("menu")
          .open(isMenuOpen)
          .on("toggle", ({ open }) => Message.ToggledMenu({ isOpen: open }))
          .children(
            h.summary(common.menu),
            h.nav.attr("aria-label", common.menu).children(
              Navigation.maySee(session, "Overview") &&
                h.a
                  .key("Overview")
                  .attrs({
                    href: StaffRoute.Overview.href(),
                    "aria-current": route._tag === "Overview" ? "page" : undefined,
                  })
                  .children(titles.Overview),
              ...Array.map(Navigation.sectionsFor(session), ({ area, entries }) =>
                h.details
                  .key(area)
                  .attrs({
                    open: Array.some(entries, (entry) => Navigation.currentFor(entry, path) !== undefined)
                      ? ""
                      : undefined,
                  })
                  .children(h.summary(frame.areas[area]), ...Array.map(entries, link)),
              ),
            ),
            h.nav
              .attr("aria-label", common.account)
              .children(
                h.p.class("faint small").children(session.name),
                ...Array.map(Navigation.ownFor(session), link),
              ),
            SignOut(h, {
              props: { subject: "staff", label: common.signOut, look: "plain" },
              onEmit: { Done: () => Message.SignedOut() },
            }),
            h.a.class("small faint").attr("href", site.sourceUrl).children(common.source),
          ),
      ),
      Rights(h, {
        props: { granted: session.permissions, usual: usualOn(route._tag) },
        view: () =>
          h.main
            .class("content")
            .id("content")
            .children(
              Navigation.maySee(session, route._tag)
                ? show(h, words, route)
                : Page(h, {
                    key: "forbidden",
                    props: { title: common.forbiddenPage.title },
                    view: (page) => h.section.class("stack").children(page.title(h.h1), h.p(common.forbiddenPage.text)),
                  }),
            ),
      }),
    );
  },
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
  Address.layer,
]);
