/** The pages for customers and visitors, with what stands around each of them. */
import { Array, Option, pipe, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";
import { ToasterRelay } from "effect/ui/kit";

import { AccountMenu } from "#components/AccountMenu";
import * as Address from "#components/Address";
import { IconButton, LinkButton, LinkIconButton } from "#components/Button";
import { CustomerEntrance } from "#components/Entrance";
import { Brand, Telling } from "#components/Frame";
import * as GoingOn from "#components/GoingOn";
import { Icon } from "#components/Icon";
import { Languages } from "#components/Languages";
import { Leave } from "#components/Leave";
import { Ways } from "#components/Missing";
import { Page, titledBy } from "#components/Page";
import { Around, Path } from "#components/Place";
import { foreign, Prose } from "#components/Prose";
import { Rights } from "#components/Rights";
import { SessionOver } from "#components/SessionOver";
import { SiteClosed } from "#components/SiteClosed";
import { Undo } from "#components/Undo";
import * as Unsent from "#components/Unsent";
import { Views } from "#components/Views";
import { catalog, Words } from "#components/Words";
import { actorIn } from "#domain/Access";
import type { FramePart } from "#domain/Front";
import { CustomerVisit, Mode } from "#domain/Site";
import type { Found } from "#domain/Translated";
import { Confirm } from "#entrance/Confirm";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import type { SharedMessages } from "#localization/Messages";

import * as Basket from "./Basket.ts";
import { CartLink } from "./CartLink.ts";
import { CartSheet } from "./CartSheet.ts";
import { Currencies } from "./Currencies.ts";
import { CurrentIssues } from "./CurrentIssues.ts";
import { ErrandBar } from "./ErrandBar.ts";
import { LetIns } from "./LetIns.ts";
import * as Navigation from "./Navigation.ts";
import { OtherMakers, TellPaid } from "./OtherMakers.ts";
import { OwnAccounts } from "./OwnAccounts.ts";
import { deny, show } from "./Pages.ts";
import { CustomerRoute, isSecret } from "./routes.ts";
import { SecondStepEnding } from "./SecondStepEnding.ts";
import { Texts } from "./Texts.ts";
import { hasUnconfirmedAddress, UnconfirmedAddress } from "./UnconfirmedAddress.ts";
import { Visit } from "./Visit.ts";

const Message = UiSchema.TaggedEnum({
  ChangedRoute: { route: CustomerRoute },
  ToggledMenu: { isOpen: Schema.Boolean },
  SawAccounts: {},
  ChoseMode: { mode: Mode },
  SignedOut: {},
  /** What was just done, by the name under which it was told. */
  TookBack: { id: Schema.String },
});

/** Somebody has pressed the button in what was told. */
const takingBack = { pressed: (id: string) => Message.TookBack({ id }), hasKey: false };

/** A link of the bar, with the pages behind it, which the menu of a small window shows as well. */
interface BarLink {
  readonly key: string;
  readonly label: string;
  readonly href: string;
  readonly lang?: string | undefined;
  readonly isCurrent: boolean;
  readonly pages: ReadonlyArray<{
    readonly key: string;
    readonly label: string;
    readonly href: string;
    readonly isCurrent: boolean;
  }>;
}

/** Where only the customer themselves change something: who gets into the account, and who gets its mails. */
const inPerson: ReadonlyArray<CustomerRoute["_tag"]> = ["Members", "Member", "Contacts"];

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
    /** In a small window the menu is in front of the page. Otherwise it is always there, in the bar. */
    isMenuOpen: Schema.Boolean,
    /** Whether they have looked at their accounts. What waits in these is asked for only then. */
    hasSeenAccounts: Schema.Boolean,
    mode: Mode,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: ($) => ({
    route: $.props.route,
    isMenuOpen: false,
    hasSeenAccounts: false,
    mode: $.props.visit.reading.mode,
  }),
  update: {
    ChangedRoute: ($, { route }) => ({ ...$.model, route, isMenuOpen: false }),
    ToggledMenu: ($, { isOpen }) => ({ ...$.model, isMenuOpen: isOpen }),
    SawAccounts: ($) => ({ ...$.model, hasSeenAccounts: true }),
    ChoseMode: ($, { mode }) => ({ ...$.model, mode }),
    SignedOut: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)),
    TookBack: ($, { id }) => $.run(Undo.make({ id }).pipe(Command.asNoop)),
  },
  subscriptions: ({ model }) => [
    Router.subscription(CustomerRoute, model.route, (route) => Message.ChangedRoute({ route })),
  ],
  view: (h, { hasSeenAccounts, isMenuOpen, mode, route }) => {
    const { texts, visit, words } = h.reads;
    const { closed, closingSoon, frame: own, person, session, site } = visit;
    const { siteClosing: closing, common } = words.messages;
    const { frame, products, titles } = texts;
    const errand = session?.errand ?? null;
    /** Who works here. Whoever came in by a link for one account can still sign in. */
    const whose = person !== null || errand !== null ? (session ?? person) : null;

    const skip = h.a.class("skip").attr("href", "#content").children(common.skip);
    const brand = Brand(h, site, CustomerRoute.Home.href());
    /** What the operator has above or below every page. */
    const around = (part: FramePart, text: Found | null) =>
      text !== null &&
      h.div
        .class("around")
        .attrs({ lang: foreign(words, text), "data-part": part })
        .children(Prose(h, text.text));
    const above = [
      site.isClosed && h.div.class("notice notice-warn").children(Icon(h, "warning"), h.p(frame.closedToOthers)),
      closingSoon !== null &&
        h.div
          .class("notice")
          .children(
            Icon(h, "schedule"),
            h.div(
              h.p(
                closingSoon.endsAt === null
                  ? closing.from(words.format.instant(closingSoon.startsAt))
                  : closing.planned(words.format.instants({ from: closingSoon.startsAt, until: closingSoon.endsAt })),
              ),
              closingSoon.text !== null &&
                h.div
                  .class("small")
                  .attr("lang", foreign(words, closingSoon.text))
                  .children(Prose(h, closingSoon.text.text)),
            ),
          ),
      // The page about the network has all of it.
      route._tag !== "Status" &&
        CurrentIssues(h, {
          props: { closed: visit.closedIssues, shown: route._tag === "NetworkIssue" ? route.params.id : null },
        }),
      around("header", own.header),
    ] as const;
    const foot = h.footer.class("foot").children(
      around("footer", own.footer),
      h.span(site.companyName),
      site.termsUrl !== null && h.a.attrs({ href: site.termsUrl, "data-part": "links" }).children(frame.terms),
      own.privacyUrl !== null && h.a.attrs({ href: own.privacyUrl, "data-part": "links" }).children(frame.privacy),
      OtherMakers(h, { props: { others: visit.others } }),
      ...Array.map(own.links, ({ label, url }) =>
        h.a
          .key(url)
          .attrs({ href: url, lang: foreign(words, label), "data-part": "links" })
          .children(label.text),
      ),
      h.a.attr("href", site.sourceUrl).children(common.source),
      Array.isReadonlyArrayNonEmpty(own.accounts) &&
        h.ul
          .class("accounts")
          .attr("data-part", "accounts")
          .children(
            Array.map(own.accounts, ({ icon, name, url }) =>
              h.li
                .key(url)
                .children(
                  h.a
                    .attrs({ href: url, "aria-label": name, title: name, rel: "me noopener" })
                    .children(
                      h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" }).children(h.path.attr("d", icon)),
                    ),
                ),
            ),
          ),
      session === null && person === null && Languages(h, words, CustomerRoute.print(route)),
      session === null && person === null && Currencies(h, words, texts.store, visit, CustomerRoute.print(route)),
    );

    /** What they have still to see to, above whatever the page is about. */
    const pending = [
      hasUnconfirmedAddress(visit) && route._tag !== "VerifyEmail" && UnconfirmedAddress(h, { props: {} }),
      person !== null &&
        person.secondStepsEndAt !== null &&
        route._tag !== "KeepSecondStep" &&
        SecondStepEnding(h, { props: { at: person.secondStepsEndAt } }),
    ] as const;

    const main = h.main.class("content").id("content");
    const waysOn = Navigation.waysOn(texts, words.messages, visit, route);

    // An address that lets in whoever has it is not handed on.
    const door = CustomerRoute.SignIn.href({ search: isSecret(route) ? {} : { next: CustomerRoute.print(route) } });

    if (closed !== null) {
      return Telling(h, words, takingBack, () =>
        h.div.class("shop").children(
          skip,
          h.header.class("bar").children(brand),
          main.children(
            Page(h, {
              props: { title: closing.title, isPrivate: true },
              view: (page) => SiteClosed(h, words, page.title(h.h1), closed),
            }),
          ),
          foot,
        ),
      );
    }

    if (Navigation.isDoor(route, session)) {
      return Telling(h, words, takingBack, () =>
        h.div
          .class("entrance")
          .children(
            skip,
            CustomerEntrance(h, { company: site.companyName, href: CustomerRoute.Home.href() }),
            h.div
              .class("entrance-page")
              .children(
                ...above,
                Ways(h, { props: waysOn, view: () => main.children(...pending, show(h, words, route)) }),
                foot,
              ),
            Confirm(h, { props: { realm: "customer" } }),
            SessionOver(h, { props: { door } }),
          ),
      );
    }

    const places = session === null ? [] : Navigation.placesFor(session, site, route);
    const lacked = Navigation.lacking(session, route);
    const links: ReadonlyArray<BarLink> = [
      ...(session === null
        ? []
        : [
            {
              key: "home",
              label: titles.Home,
              href: CustomerRoute.Home.href(),
              isCurrent: route._tag === "Home",
              pages: [],
            },
          ]),
      ...Array.map(places, ({ area, href, isCurrent, pages }) => ({
        key: area,
        label: frame.areas[area],
        href,
        isCurrent,
        pages: Array.map(pages, ({ href: of, isCurrent: isHere, tag }) => ({
          // In some languages, an account and all of them are called the same.
          key: tag,
          // Beside its parts, the list of all is called so.
          label: tag === "Products" ? products.all : titles[tag],
          href: of(),
          isCurrent: isHere,
        })),
      })),
      ...pipe(
        own.menu,
        Array.filter(
          (entry) =>
            entry._tag === "Link" ||
            (Navigation.isOpenTo(entry.page, session, site) &&
              (session === null || !Navigation.isAmongSupport(entry.page))),
        ),
        Array.map((entry) =>
          entry._tag === "Page"
            ? {
                key: entry.page,
                label: Navigation.nameOf(texts, session, entry.page),
                href: Navigation.open[entry.page].href(),
                isCurrent: route._tag === entry.page,
                pages: [],
              }
            : {
                key: entry.url,
                label: entry.label.text,
                lang: foreign(words, entry.label),
                href: entry.url,
                isCurrent: false,
                pages: [],
              },
        ),
      ),
    ];
    const area = Option.getOrNull(Array.findFirst(links, ({ isCurrent, pages }) => isCurrent && pages.length > 1));

    const shop = () =>
      h.div.class("shop").children(
        ToasterRelay(h, {}),
        skip,
        errand !== null && session !== null && ErrandBar(h, { props: { account: session.id, errand } }),
        h.header.class("bar").children(
          brand,
          h.nav
            .class("site-menu")
            .attrs({ id: "menu", "aria-label": common.menu, "data-part": "menu" })
            .popover("auto", isMenuOpen)
            .on("toggle", ({ open }) => Message.ToggledMenu({ isOpen: open }))
            .children(
              h.div.class("site-menu-head").children(
                h.span(site.companyName),
                IconButton(h, {
                  icon: "close",
                  label: common.close,
                  isBare: true,
                  onPress: Message.ToggledMenu({ isOpen: false }),
                }),
              ),
              h.ul.children(
                ...Array.map(links, ({ href, isCurrent, key, label, lang, pages }) =>
                  h.li.key(key).children(
                    h.a
                      .attrs({
                        href,
                        lang,
                        "aria-current": isCurrent ? (pages.length > 1 ? "true" : "page") : undefined,
                      })
                      .children(label),
                    pages.length > 1 &&
                      h.ul.children(
                        ...Array.map(pages, (page) =>
                          h.li
                            .key(page.key)
                            .children(
                              h.a
                                .attrs({ href: page.href, "aria-current": page.isCurrent ? "page" : undefined })
                                .children(page.label),
                            ),
                        ),
                      ),
                  ),
                ),
                person === null &&
                  h.li
                    .key("signIn")
                    .class("only-narrow")
                    .children(h.a.attr("href", CustomerRoute.SignIn.href()).children(common.signIn)),
              ),
            ),
          h.div.class("bar-end").children(
            Navigation.isOpenTo("Help", session, site) &&
              h.span.class("only-narrow").children(
                LinkIconButton(h, {
                  icon: "search",
                  label: texts.content.help.search,
                  href: CustomerRoute.Help.href(),
                }),
              ),
            CartLink(h, {}),
            whose === null
              ? h.span
                  .class("only-wide")
                  .children(LinkButton(h, { label: common.signIn, look: "text", href: CustomerRoute.SignIn.href() }))
              : AccountMenu(h, {
                  props: {
                    id: h.id("account"),
                    realm: "customer",
                    name: whose.name,
                    links:
                      errand === null
                        ? [{ label: titles.Security, icon: "lock", href: CustomerRoute.Security.href() }]
                        : [],
                    mode,
                    hasSignOut: errand === null,
                  },
                  slots: {
                    first: errand === null ? OwnAccounts(h, { props: { isShown: hasSeenAccounts } }) : null,
                    more: null,
                  },
                  onEmit: {
                    Opened: () => Message.SawAccounts(),
                    ChoseMode: ({ mode: chosen }) => Message.ChoseMode({ mode: chosen }),
                    SignedOut: () => Message.SignedOut(),
                  },
                }),
            IconButton(h, {
              icon: "menu",
              label: common.menu,
              isBare: true,
              onPress: Message.ToggledMenu({ isOpen: true }),
            }),
          ),
        ),
        area !== null && h.div.class("bar-beside").children(Views(h, area.label, area.pages)),
        ...above,
        Rights(h, {
          props: { looksOnly: errand !== null && (!errand.mayChange || Array.contains(inPerson, route._tag)) },
          view: () =>
            Ways(h, {
              props: waysOn,
              view: () =>
                main.children(
                  !Navigation.isPlaced(route) && Path(h, words, Navigation.above(words, texts, places, route)),
                  ...pending,
                  lacked === null
                    ? show(h, words, route)
                    : deny(h, words, route, { title: titles[lacked.tag], needed: lacked.needed }),
                ),
            }),
        }),
        foot,
        CartSheet(h, {}),
        Confirm(h, { props: { realm: "customer" } }),
        SessionOver(h, { props: { door } }),
        person !== null && LetIns(h, { props: {} }),
      );
    return Telling(h, words, takingBack, shop);
  },
  head: ({ model: { mode }, props: { visit } }) => [
    titledBy(visit.site.companyName),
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
  Around,
  Basket.Basket,
  Basket.layer,
  {
    provider: Unsent.Unsent,
    props: ({ visit: { session } }) => ({ owner: session === null ? null : actorIn(session) }),
  },
  Unsent.layer,
  Address.layer,
  TellPaid.layer,
  Undo.layer,
  GoingOn.layer,
]);
