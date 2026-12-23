/** The pages for staff, with what stands around each of them. */
import { badgeText } from "@nmnmcc/material/Badge";
import { ExtendedFab } from "@nmnmcc/material/Fab";
import { Icon } from "@nmnmcc/material/Icon";
import { IconButton } from "@nmnmcc/material/IconButton";
import { Menu, MenuLinkItem } from "@nmnmcc/material/Menu";
import { NavigationRail } from "@nmnmcc/material/NavigationRail";
import { Array, Number, Option, Record, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";
import { ToasterRelay } from "effect/ui/kit";

import { AccountMenu } from "#components/AccountMenu";
import * as Address from "#components/Address";
import { Brand, Tabs, Telling } from "#components/Frame";
import { Languages } from "#components/Languages";
import { Leave } from "#components/Leave";
import { Ways } from "#components/Missing";
import { Page } from "#components/Page";
import { Rights } from "#components/Rights";
import { Undo } from "#components/Undo";
import { catalog, Words } from "#components/Words";
import { Mode, StaffVisit } from "#domain/Site";
import { Confirm } from "#entrance/Confirm";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import type { SharedMessages } from "#localization/Messages";

import { outside, portraitAt } from "./Client.ts";
import { Side } from "./CustomerBar.ts";
import * as Navigation from "./Navigation.ts";
import { show } from "./Pages.ts";
import { StaffRoute, usualOn } from "./routes.ts";
import { FindEverything, SearchField } from "./Search.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";
import { CountTickets, GetCounts, waitingOf } from "./Waiting.ts";

const Message = UiSchema.TaggedEnum({
  ChangedRoute: { route: StaffRoute },
  ToggledMenu: { isOpen: Schema.Boolean, isInFront: Schema.Boolean },
  AskedToCreate: { isOpen: Schema.Boolean },
  ChoseMode: { mode: Mode },
  SignedOut: {},
  /** Somebody takes back what they were just told of. */
  TookBack: { id: Schema.String },
});

/** The page is made with what was true when it was opened, so this is asked for once it is there. */
class GetSurroundings extends UiHttpApi.QueryService<GetSurroundings>()("staff/GetSurroundings", {
  ...outside,
  group: "staffSelf",
  endpoint: "surroundings",
}) {}

const props = Schema.Struct({
  route: StaffRoute,
  visit: StaffVisit,
  shared: catalog<SharedMessages>(),
  texts: catalog<StaffTexts>(),
});

const Frame = Html.component({
  name: "Frame",
  props,
  model: Schema.Struct({
    route: StaffRoute,
    /** The menu of areas: folded up, beside the page, or in front of it where there is no room. */
    menu: Schema.Literals(["folded", "beside", "before"]),
    isCreating: Schema.Boolean,
    mode: Mode,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    counts: { query: GetCounts, args: ({ props: { visit } }) => (visit.session === null ? undefined : {}) },
    tickets: { query: CountTickets, args: ({ reads: { visit } }) => (visit.sees("Tickets") ? {} : undefined) },
  },
}).make({
  init: ($) => ({ route: $.props.route, menu: "folded", isCreating: false, mode: $.props.visit.reading.mode }),
  update: {
    ChangedRoute: ($, { route }) => ({
      ...$.model,
      route,
      menu: $.model.menu === "before" ? "folded" : $.model.menu,
      isCreating: false,
    }),
    ToggledMenu: ($, { isInFront, isOpen }) => ({
      ...$.model,
      menu: !isOpen ? "folded" : isInFront ? "before" : "beside",
    }),
    AskedToCreate: ($, { isOpen }) => ({ ...$.model, isCreating: isOpen }),
    ChoseMode: ($, { mode }) => ({ ...$.model, mode }),
    SignedOut: ($) => $.run(Leave.make({ to: StaffRoute.SignIn.href() }).pipe(Command.asNoop)),
    TookBack: ($, { id }) => $.run(Undo.make({ id }).pipe(Command.asNoop)),
  },
  subscriptions: ({ model }) => [
    Router.subscription(StaffRoute, model.route, (route) => Message.ChangedRoute({ route })),
  ],
  head: ({ model: { mode }, props: { visit } }) => [
    Head.titleTemplate((title) => `${title} · ${visit.site.companyName}`),
    HtmlHead.lang(visit.reading.language),
    HtmlHead.htmlData("data-mode", mode),
    HtmlHead.htmlData("data-corners", visit.site.corners),
    HtmlHead.meta({ name: "robots", content: "noindex" }),
  ],
  view: (h, { isCreating, menu, mode, route }) => {
    const { texts, visit, words } = h.reads;
    const { session, site } = visit;
    const { common } = words.messages;
    const { frame, titles } = texts;
    const path = StaffRoute.printPath(route);
    const skip = h.a.class("skip").attr("href", "#content").children(common.skip);
    const brand = Brand(h, site, StaffRoute.Overview.href());
    const main = h.main.class("content").id("content");
    const waysOn = Navigation.waysOn(texts, words.messages, visit, route);

    if (session === null) {
      return Telling(h, words, () =>
        h.div
          .class("app")
          .children(
            skip,
            h.header.class("bar").children(brand),
            Ways(h, { props: waysOn, view: () => main.children(show(h, words, route)) }),
            h.footer
              .class("foot")
              .children(
                Languages(h, words, StaffRoute.print(route)),
                h.a.attr("href", site.sourceUrl).children(common.source),
              ),
          ),
      );
    }

    const sections = Navigation.sectionsFor(session, site);
    const here = Option.getOrNull(
      Array.findFirst(
        sections,
        ({ entries, home }) =>
          home?.() === path || Array.some(entries, (entry) => Navigation.currentFor(entry, path) !== undefined),
      ),
    );
    const waiting: Record.ReadonlyRecord<string, number> = Option.match(AsyncResult.value(h.queries.counts), {
      onNone: () => ({}),
      onSome: (counts) =>
        waitingOf(
          counts,
          Option.getOrElse(AsyncResult.value(h.queries.tickets), () => []),
        ),
    });
    /** The number beside a link to pages on which something waits. */
    const marked = (entries: ReadonlyArray<Navigation.Entry>) => {
      const count = Number.sumAll(Array.getSomes(Array.map(entries, ({ tag }) => Record.get(waiting, tag))));
      return count > 0 ? { badge: badgeText(count), badgeLabel: frame.waiting(words.format.number(count)) } : {};
    };
    const made = Navigation.madeBy(session);
    const create = (isWide: boolean) =>
      Menu(h, {
        key: "create",
        props: { open: isCreating, items: Array.map(made, ({ href, tag }) => ({ value: href(), label: titles[tag] })) },
        onEmit: (event) =>
          event._tag === "RequestedOpen" || event._tag === "RequestedClose"
            ? Message.AskedToCreate({ isOpen: event._tag === "RequestedOpen" })
            : undefined,
        view: (parts) =>
          h.div.class("create").children(
            parts.trigger({ element: ExtendedFab(h, { icon: "add", label: frame.create, expanded: isWide }) }),
            parts.positioner(h.div).children(
              parts.popup(h.div.attr("aria-label", frame.create)).children(
                ...Array.map(made, ({ href, icon, tag }) =>
                  parts.linkItem({
                    element: MenuLinkItem(h, { label: titles[tag], leadingIcon: icon, href: href() }),
                    value: href(),
                  }),
                ),
              ),
            ),
          ),
      });

    const office = () =>
      h.div.class("office dense").children(
        ToasterRelay(h, {}),
        skip,
        NavigationRail(h, {
          label: common.menu,
          value: here?.area ?? null,
          expanded: menu !== "folded",
          modal: menu === "before",
          menu: { label: common.menu, onToggle: (isOpen) => Message.ToggledMenu({ isOpen, isInFront: false }) },
          fab: (isWide) => [Array.isReadonlyArrayNonEmpty(made) && create(isWide)],
          sections: [
            {
              destinations: Array.flatMap(sections, ({ area, entries, home, icon }) =>
                Option.match(Array.head(entries), {
                  onNone: () => [],
                  onSome: ({ href }) => [
                    { value: area, label: frame.areas[area], icon, href: (home ?? href)(), ...marked(entries) },
                  ],
                }),
              ),
            },
          ],
        }),
        h.div.class("office-page").children(
          h.header.class("bar").children(
            h.div.class("only-narrow").children(
              IconButton(h, {
                icon: "menu",
                ariaLabel: common.menu,
                onPress: Message.ToggledMenu({ isOpen: true, isInFront: true }),
              }),
            ),
            brand,
            SearchField(h, {}),
            AccountMenu(h, {
              props: {
                realm: "staff",
                name: session.name,
                email: session.email,
                ...(session.picture === null ? {} : { picture: portraitAt(site, session.picture) }),
                links: Array.map(Navigation.ownFor(session), ({ href, icon, tag }) => ({
                  label: titles[tag],
                  icon,
                  href: href(),
                })),
                mode,
                hasSignOut: true,
              },
              onEmit: {
                ChoseMode: ({ mode: chosen }) => Message.ChoseMode({ mode: chosen }),
                SignedOut: () => Message.SignedOut(),
              },
            }),
          ),
          here !== null &&
            here.home === undefined &&
            here.entries.length > 1 &&
            Tabs(
              h,
              frame.areas[here.area],
              Array.map(here.entries, (entry) => ({
                href: entry.href(),
                label: titles[entry.tag],
                current: Navigation.currentFor(entry, path),
                ...marked([entry]),
              })),
            ),
          h.div
            .class("above")
            .children(
              site.isClosed &&
                h.p
                  .class("notice notice-warn")
                  .children(
                    frame.closed,
                    " ",
                    Navigation.maySee(session, "Settings") &&
                      h.a
                        .attr("href", StaffRoute.Settings.href({ params: { section: "maintenance" } }))
                        .children(texts.settings.section.maintenance),
                  ),
            ),
          Rights(h, {
            props: { granted: session.permissions, usual: usualOn(route) },
            view: () =>
              Ways(h, {
                props: waysOn,
                view: () =>
                  main.children(
                    here?.home !== undefined &&
                      path !== here.home() &&
                      h.nav
                        .class("up")
                        .children(
                          h.a.attr("href", here.home()).children(Icon(h, "arrow_back"), frame.areas[here.area]),
                        ),
                    Navigation.maySee(session, route._tag) && Navigation.isThere(site, route._tag)
                      ? show(h, words, route)
                      : Page(h, {
                          key: "forbidden",
                          props: { title: common.forbiddenPage.title },
                          view: (page) =>
                            h.section.class("stack").children(page.title(h.h1), h.p(common.forbiddenPage.text)),
                        }),
                  ),
              }),
          }),
          h.footer.class("foot").children(h.a.attr("href", site.sourceUrl).children(common.source)),
        ),
        Confirm(h, { props: { realm: "staff" } }),
      );
    return Telling(h, words, office, (id) => Message.TookBack({ id }));
  },
});

/** The frame with all that its parts read: the texts, the installation, and who looks at it. */
const Provided = Component.provide(Frame, [
  {
    provider: Words,
    props: ({ shared, visit: { openedAt, reading, site } }) => ({ messages: shared, openedAt, reading, site }),
  },
  { provider: Texts, props: ({ texts }) => ({ texts }) },
  { provider: Visit, props: ({ visit }) => visit },
  Rights,
  Side,
  Address.layer,
  GetCounts.layer,
  CountTickets.layer,
  FindEverything.layer,
  Undo.layer,
]);

/** The page as the installation is now. Whoever changes its name or a role sees that at once. */
export const App = Html.component({
  name: "App",
  props,
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    surroundings: {
      query: GetSurroundings,
      args: ({ props: { visit } }) => (visit.session === null ? undefined : {}),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      Provided(h, {
        props: {
          ...h.props,
          visit: { ...h.props.visit, ...Option.getOrNull(AsyncResult.value(h.queries.surroundings)) },
        },
      }),
  })
  .pipe(Component.provide(GetSurroundings.layer));
