/** The pages for customers and visitors, with what stands around each of them. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { IconButton } from "@nmnmcc/material/IconButton";
import { NavigationBar } from "@nmnmcc/material/NavigationBar";
import { NavigationRail } from "@nmnmcc/material/NavigationRail";
import { Ripple } from "@nmnmcc/material/Ripple";
import { Array, Option, Schema } from "effect";
import { Command, Component, Head, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { AccountMenu } from "#components/AccountMenu";
import * as Action from "#components/Action";
import * as Address from "#components/Address";
import { FabLink, Tabs, Telling } from "#components/Frame";
import { Languages } from "#components/Languages";
import { Leave } from "#components/Leave";
import { Rights } from "#components/Rights";
import { SignOut } from "#components/SignOut";
import { catalog, Words } from "#components/Words";
import { CustomerVisit, Mode } from "#domain/Site";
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
  ToggledMenu: { isOpen: Schema.Boolean, isInFront: Schema.Boolean },
  ChoseMode: { mode: Mode },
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
  model: Schema.Struct({
    route: CustomerRoute,
    /** The menu: folded up, beside the page, or in front of it where there is no room. */
    menu: Schema.Literals(["folded", "beside", "before"]),
    mode: Mode,
    hasSentLink: Schema.Boolean,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: ($) => ({ route: $.props.route, menu: "folded", mode: $.props.visit.reading.mode, hasSentLink: false }),
  update: {
    ChangedRoute: ($, { route }) => ({
      ...$.model,
      route,
      menu: $.model.menu === "before" ? "folded" : $.model.menu,
    }),
    ToggledMenu: ($, { isInFront, isOpen }) => ({
      ...$.model,
      menu: !isOpen ? "folded" : isInFront ? "before" : "beside",
    }),
    ChoseMode: ($, { mode }) => ({ ...$.model, mode }),
    SignedOut: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)),
    StoppedActing: ($) => {
      const { session } = $.reads.visit;
      const to =
        session === null ? StaffRoute.Customers.href() : StaffRoute.Customer.href({ params: { id: session.id } });
      return $.run(Leave.make({ to }).pipe(Command.asNoop));
    },
    SentLink: ($) => ({ ...$.model, hasSentLink: true }),
  },
  subscriptions: ({ model }) => [
    Router.subscription(CustomerRoute, model.route, (route) => Message.ChangedRoute({ route })),
  ],
  view: (h, { hasSentLink, menu, mode, route }) => {
    const { texts, visit, words } = h.reads;
    const { person, session, site } = visit;
    const { common } = words.messages;
    const { frame, titles } = texts;

    const open = Array.map(Navigation.open, ({ href, icon, tag }) => ({
      value: tag,
      label: titles[tag],
      icon,
      href: href(),
    }));
    const skip = h.a.class("skip").attr("href", "#content").children(common.skip);
    const brand = h.a.class("brand").attr("href", CustomerRoute.Home.href()).children(site.companyName);
    const menuButton = IconButton(h, {
      icon: "menu",
      ariaLabel: common.menu,
      onPress: Message.ToggledMenu({ isOpen: true, isInFront: true }),
    });
    const cart = CartLink(h, { props: { isCurrent: route._tag === "Cart" } });
    const foot = h.footer
      .class("foot")
      .children(
        session === null && person === null && Languages(h, words, CustomerRoute.print(route)),
        h.div
          .class("row")
          .children(
            site.termsUrl !== null && h.a.attr("href", site.termsUrl).children(frame.terms),
            ...Array.map(site.footerLinks, ({ label, url }) =>
              h.a.key(url).attr("href", url).children(words.translate(label)),
            ),
            h.a.attr("href", site.sourceUrl).children(common.source),
          ),
      );

    /** Who has signed in, but has not confirmed their address yet. */
    const unconfirmed =
      person !== null &&
      site.verification &&
      !person.isVerified &&
      route._tag !== "VerifyEmail" &&
      h.div
        .class("notice notice-warn")
        .attr("role", "status")
        .children(
          Icon(h, "mark_email_unread"),
          h.p(hasSentLink ? frame.sent : frame.unverified),
          !hasSentLink &&
            SendAgain(h, {
              props: { subject: null, label: frame.sendAgain },
              onEmit: { Done: () => Message.SentLink() },
            }),
        );
    const accountMenu = (
      links: ReadonlyArray<{ readonly label: string; readonly icon: string; readonly href: string }>,
    ) =>
      person !== null &&
      AccountMenu(h, {
        props: { realm: "customer", name: person.name, email: person.email, links, mode, hasSignOut: true },
        onEmit: {
          ChoseMode: ({ mode: chosen }) => Message.ChoseMode({ mode: chosen }),
          SignedOut: () => Message.SignedOut(),
        },
      });

    if (session === null) {
      return Telling(h, words, () =>
        h.div.class("app").children(
          skip,
          h.header.class("bar").children(
            h.div.class("only-narrow").children(menuButton),
            brand,
            h.nav
              .class("bar-links only-wide")
              .attr("aria-label", common.menu)
              .children(
                ...Array.map(open, ({ href, label, value }) =>
                  h.a
                    .key(value)
                    .class("bar-link md-interactive")
                    .attrs({ href, "aria-current": route._tag === value ? "page" : undefined })
                    .children(Ripple(h), label),
                ),
              ),
            h.div.class("bar-end").children(
              cart,
              person === null
                ? LinkButton(h, { label: common.signIn, color: "tonal", href: CustomerRoute.SignIn.href() })
                : accountMenu([
                    { label: titles.Accounts, icon: "switch_account", href: CustomerRoute.Accounts.href() },
                    { label: titles.Security, icon: "lock", href: CustomerRoute.Security.href() },
                  ]),
            ),
          ),
          NavigationRail(h, {
            label: common.menu,
            value: route._tag,
            expanded: menu !== "folded",
            modal: true,
            hideWhenCollapsed: true,
            menu: { label: common.menu, onToggle: (isOpen) => Message.ToggledMenu({ isOpen, isInFront: true }) },
            sections: [{ destinations: open }],
          }),
          h.main
            .class("content stack")
            .id("content")
            .children(unconfirmed, show(h, words, route)),
          foot,
        ),
      );
    }

    const places = Navigation.placesFor(session, site, route);
    const here = Option.getOrNull(Array.findFirst(places, ({ isCurrent }) => isCurrent));
    const value = route._tag === "Home" ? "home" : (here?.area ?? null);
    const destinations = [
      { value: "home", label: titles.Home, icon: "home", href: CustomerRoute.Home.href() },
      ...Array.map(places, ({ area, href, icon }) => ({ value: area, label: frame.areas[area], icon, href })),
    ];
    const order = (isWide: boolean) =>
      FabLink(h, { icon: "add_shopping_cart", label: titles.Store, href: CustomerRoute.Store.href(), isWide });

    return Telling(h, words, () =>
      h.div.class("office").children(
        skip,
        NavigationRail(h, {
          label: common.menu,
          value: value ?? route._tag,
          expanded: menu !== "folded",
          modal: menu === "before",
          menu: { label: common.menu, onToggle: (isOpen) => Message.ToggledMenu({ isOpen, isInFront: false }) },
          fab: (isWide) => [order(isWide)],
          sections: [
            { destinations },
            ...(menu === "folded" ? [] : [{ header: site.companyName, destinations: open }]),
          ],
        }),
        h.div.class("office-page").children(
          h.header.class("bar").children(
            h.div.class("only-narrow").children(menuButton),
            brand,
            h.div.class("bar-end").children(
              cart,
              accountMenu(
                Array.map(Navigation.ownFor(session, site), ({ href, icon, tag }) => ({
                  label: titles[tag],
                  icon,
                  href: href(),
                })),
              ),
            ),
          ),
          here !== null &&
            here.entries.length > 1 &&
            Tabs(
              h,
              frame.areas[here.area],
              Array.map(here.entries, ({ href, tag }) => ({
                href: href(),
                label: titles[tag],
                current: route._tag === tag ? "page" : undefined,
              })),
            ),
          h.main
            .class("content stack")
            .id("content")
            .children(
              session.as._tag === "Staff" &&
                h.div.class("notice notice-warn").children(
                  Icon(h, "supervisor_account"),
                  h.p(frame.acting(session.as.name, session.name)),
                  SignOut(h, {
                    props: { subject: "customer", label: frame.stopActing },
                    onEmit: { Done: () => Message.StoppedActing() },
                  }),
                ),
              unconfirmed,
              show(h, words, route),
            ),
          foot,
        ),
        h.div.class("only-narrow office-bar").children(NavigationBar(h, { label: common.menu, value, destinations })),
      ),
    );
  },
  head: ({ model: { mode }, props: { visit } }) => [
    Head.titleTemplate((title) => `${title} · ${visit.site.companyName}`),
    HtmlHead.lang(visit.reading.language),
    HtmlHead.htmlData("data-mode", mode),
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
