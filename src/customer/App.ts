/** The pages for customers and visitors, with what stands around each of them. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { IconButton } from "@nmnmcc/material/IconButton";
import { NavigationBar } from "@nmnmcc/material/NavigationBar";
import { NavigationRail } from "@nmnmcc/material/NavigationRail";
import { Ripple } from "@nmnmcc/material/Ripple";
import { Array, Option, pipe, Schema } from "effect";
import { Command, Component, Head, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { AccountMenu } from "#components/AccountMenu";
import * as Action from "#components/Action";
import * as Address from "#components/Address";
import { Brand, FabLink, Tabs, Telling } from "#components/Frame";
import { Languages } from "#components/Languages";
import { Leave } from "#components/Leave";
import { Page } from "#components/Page";
import { foreign, Prose } from "#components/Prose";
import { Rights } from "#components/Rights";
import { SignOut } from "#components/SignOut";
import { catalog, Words } from "#components/Words";
import { CustomerVisit, Mode } from "#domain/Site";
import type { Found } from "#domain/Translated";
import { Confirm } from "#entrance/Confirm";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import type { SharedMessages } from "#localization/Messages";
import { StaffRoute } from "#staff/routes";

import * as Basket from "./Basket.ts";
import { CartLink } from "./CartLink.ts";
import { commands } from "./Client.ts";
import * as Navigation from "./Navigation.ts";
import { OtherMakers, TellPaid } from "./OtherMakers.ts";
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
    const { closed, frame: own, person, session, site } = visit;
    const { common } = words.messages;
    const { frame, titles } = texts;

    const open = pipe(
      own.menu,
      Array.filter((entry) => entry._tag === "Link" || Navigation.isOpenTo(entry.page, session, site)),
      Array.map((entry) =>
        entry._tag === "Page"
          ? {
              value: entry.page,
              label: titles[entry.page],
              lang: undefined,
              icon: Navigation.open[entry.page].icon,
              href: Navigation.open[entry.page].href(),
            }
          : {
              value: entry.url,
              label: entry.label.text,
              lang: foreign(words, entry.label),
              icon: "link",
              href: entry.url,
            },
      ),
    );
    const skip = h.a.class("skip").attr("href", "#content").children(common.skip);
    const brand = Brand(h, site, CustomerRoute.Home.href());
    const menuButton = IconButton(h, {
      icon: "menu",
      ariaLabel: common.menu,
      onPress: Message.ToggledMenu({ isOpen: true, isInFront: true }),
    });
    const cart = CartLink(h, { props: { isCurrent: route._tag === "Cart" } });
    /** What the operator has above or below every page. */
    const around = (text: Found | null) =>
      text !== null && h.div.class("around").attr("lang", foreign(words, text)).children(Prose(h, text.text));
    const above = h.div
      .class("above")
      .children(site.isClosed && h.p.class("notice notice-warn").children(frame.closed.toOthers), around(own.header));
    const foot = h.footer.class("foot").children(
      around(own.footer),
      Array.isReadonlyArrayNonEmpty(own.accounts) &&
        h.ul.class("accounts").children(
          Array.map(own.accounts, ({ icon, name, url }) =>
            h.li.key(url).children(
              h.a
                .class("account md-interactive")
                .attrs({ href: url, "aria-label": name, title: name, rel: "me noopener" })
                .children(
                  Ripple(h),
                  h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" }).children(h.path.attr("d", icon)),
                ),
            ),
          ),
        ),
      session === null && person === null && Languages(h, words, CustomerRoute.print(route)),
      h.div.class("row").children(
        site.termsUrl !== null && h.a.attr("href", site.termsUrl).children(frame.terms),
        own.privacyUrl !== null && h.a.attr("href", own.privacyUrl).children(frame.privacy),
        OtherMakers(h, { props: { others: visit.others } }),
        ...Array.map(own.links, ({ label, url }) =>
          h.a
            .key(url)
            .attrs({ href: url, lang: foreign(words, label) })
            .children(label.text),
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

    if (closed !== null) {
      return Telling(h, words, () =>
        h.div.class("app").children(
          skip,
          h.header.class("bar").children(brand),
          h.main
            .class("content")
            .id("content")
            .children(
              Page(h, {
                props: { title: frame.closed.title, isPrivate: true },
                view: (page) =>
                  h.section
                    .class("stack")
                    .children(
                      page.title(h.h1),
                      closed.text === null
                        ? h.p(frame.closed.text)
                        : h.div.attr("lang", foreign(words, closed.text)).children(Prose(h, closed.text.text)),
                    ),
              }),
            ),
          foot,
        ),
      );
    }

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
                ...Array.map(open, ({ href, label, lang, value }) =>
                  h.a
                    .key(value)
                    .class("bar-link md-interactive")
                    .attrs({ href, lang, "aria-current": route._tag === value ? "page" : undefined })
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
          above,
          h.main
            .class("content stack")
            .id("content")
            .children(unconfirmed, show(h, words, route)),
          foot,
          Confirm(h, { props: { realm: "customer" } }),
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
          above,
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
        Confirm(h, { props: { realm: "customer" } }),
      ),
    );
  },
  head: ({ model: { mode }, props: { visit } }) => [
    Head.titleTemplate((title) => `${title} · ${visit.site.companyName}`),
    HtmlHead.lang(visit.reading.language),
    HtmlHead.htmlData("data-mode", mode),
    HtmlHead.htmlData("data-corners", visit.site.corners),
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
  TellPaid.layer,
]);
