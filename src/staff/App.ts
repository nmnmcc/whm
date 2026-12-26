/** The pages for staff, with what stands around each of them. */
import { Array, Layer, Number, Option, Record, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlHead, HtmlSubscription } from "effect/ui/html";
import { ToasterRelay } from "effect/ui/kit";

import { AccountMenu } from "#components/AccountMenu";
import * as Action from "#components/Action";
import * as Address from "#components/Address";
import { IconButton } from "#components/Button";
import { StaffEntrance } from "#components/Entrance";
import { Telling } from "#components/Frame";
import * as GoingOn from "#components/GoingOn";
import { Icon } from "#components/Icon";
import { Languages } from "#components/Languages";
import { AskAgain, Leave } from "#components/Leave";
import { Menu, MenuButton, MenuLink, MenuPart } from "#components/Menu";
import { Ways } from "#components/Missing";
import { Page, titledBy } from "#components/Page";
import { Around, Path } from "#components/Place";
import { Figures } from "#components/Record";
import { Rights } from "#components/Rights";
import { SessionOver } from "#components/SessionOver";
import { Sign } from "#components/Sign";
import { Undo } from "#components/Undo";
import { catalog, Words } from "#components/Words";
import { Mode, StaffVisit } from "#domain/Site";
import { Confirm } from "#entrance/Confirm";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import type { SharedMessages } from "#localization/Messages";

import * as Answering from "./Answering.ts";
import { commands, outside, portraitAt } from "./Client.ts";
import { Side } from "./CustomerBar.ts";
import { going } from "./Going.ts";
import * as Navigation from "./Navigation.ts";
import { Notices } from "./Notices.ts";
import { show } from "./Pages.ts";
import { neededName } from "./Permissions.ts";
import { needsOf, StaffRoute, usualOn } from "./routes.ts";
import { FindEverything, SearchField } from "./Search.ts";
import { SetupColumn } from "./SetupColumn.ts";
import { caps, KeyList, leadingFor, withCommand } from "./Shortcuts.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";
import { CountQueue, CountTickets, GetCounts, waitingOf } from "./Waiting.ts";

const Area = Schema.Literals(Navigation.areas);

const Message = UiSchema.TaggedEnum({
  ChangedRoute: { route: StaffRoute },
  ToggledMenu: { isOpen: Schema.Boolean },
  /** The pages of an area are shown in the menu of a small window, or are not any more. */
  Unfolded: { area: Area },
  ToggledKeys: { isOpen: Schema.Boolean },
  /** Keys lead to a page. */
  /** Keys were pressed that lead somewhere from the page that is open then. */
  Pressed: { tag: Schema.String },
  ChoseMode: { mode: Mode },
  SignedOut: {},
  /** They see everything as themselves again. */
  LookedNormally: {},
  /** Somebody takes back what they were just told of. */
  TookBack: { id: Schema.String },
});

/** Somebody has pressed the button in what was told. */
const takeBack = (id: string) => Message.TookBack({ id });

/** The page is made with what was true when it was opened, so this is asked for once it is there. */
class GetSurroundings extends UiHttpApi.QueryService<GetSurroundings>()("staff/GetSurroundings", {
  ...outside,
  group: "staffSelf",
  endpoint: "surroundings",
}) {}

class LookNormally extends UiHttpApi.CommandService<LookNormally>()("staff/LookNormally", {
  ...commands,
  invalidates: () => [],
  group: "staffSignIn",
  endpoint: "lookNormally",
}) {}
const LookButton = Action.make("LookButton", Schema.Null, { command: LookNormally, args: () => ({}) });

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
    /** In a small window the menu is in front of the page. Otherwise it is always there. */
    isMenuOpen: Schema.Boolean,
    unfolded: Schema.NullOr(Area),
    areKeysOpen: Schema.Boolean,
    mode: Mode,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    counts: { query: GetCounts, args: ({ props: { visit } }) => (visit.session === null ? undefined : {}) },
    tickets: { query: CountTickets, args: ({ reads: { visit } }) => (visit.sees("Tickets") ? {} : undefined) },
    queue: {
      query: CountQueue,
      args: ({ reads: { visit } }) => (visit.sees("Queue") ? { query: { assignee: "mine" as const } } : undefined),
    },
  },
}).make({
  init: ($) => ({
    route: $.props.route,
    isMenuOpen: false,
    unfolded: null,
    areKeysOpen: false,
    mode: $.props.visit.reading.mode,
  }),
  update: {
    ChangedRoute: ($, { route }) => ({
      ...$.model,
      route,
      isMenuOpen: false,
      unfolded: null,
      areKeysOpen: false,
    }),
    ToggledMenu: ($, { isOpen }) => ({ ...$.model, isMenuOpen: isOpen }),
    Unfolded: ($, { area }) => ({ ...$.model, unfolded: $.model.unfolded === area ? null : area }),
    ToggledKeys: ($, { isOpen }) => ({ ...$.model, areKeysOpen: isOpen }),
    Pressed: ($, { tag }) => {
      const { session } = $.props.visit;
      const to = session === null ? [] : leadingFor(session, $.model.route);
      return Array.findFirst(to, (one) => one.tag === tag).pipe(
        Option.flatMap(({ href }) => going(href())),
        Option.match({ onNone: () => $.model, onSome: (command) => $.run(command) }),
      );
    },
    ChoseMode: ($, { mode }) => ({ ...$.model, mode }),
    SignedOut: ($) => $.run(Leave.make({ to: StaffRoute.SignIn.href() }).pipe(Command.asNoop)),
    LookedNormally: ($) => $.run(AskAgain.make().pipe(Command.asNoop)),
    TookBack: ($, { id }) => $.run(Undo.make({ id }).pipe(Command.asNoop)),
  },
  subscriptions: ({ model, props: { visit } }) => [
    Router.subscription(StaffRoute, model.route, (route) => Message.ChangedRoute({ route })),
    visit.session !== null &&
      HtmlSubscription.keySequences([
        { key: "/", mod: true, whileTyping: true, message: Message.ToggledKeys({ isOpen: true }) },
        ...Array.map(leadingFor(visit.session, model.route), ({ keys, tag }) => ({
          keys,
          message: Message.Pressed({ tag }),
        })),
      ]),
  ],
  head: ({ model: { mode }, props: { visit } }) => [
    titledBy(visit.site.companyName),
    HtmlHead.lang(visit.reading.language),
    HtmlHead.htmlData("data-mode", mode),
    HtmlHead.meta({ name: "robots", content: "noindex" }),
  ],
  view: (h, { areKeysOpen, isMenuOpen, mode, route, unfolded }) => {
    const { texts, visit, words } = h.reads;
    const { session, site } = visit;
    const { common } = words.messages;
    const { frame, titles } = texts;
    const path = StaffRoute.printPath(route);
    const skip = h.a.class("skip").attr("href", "#content").children(common.skip);
    const main = h.main.class("content").id("content");
    const waysOn = Navigation.waysOn(texts, words.messages, visit, route);

    if (session === null) {
      return Telling(h, words, takeBack, () =>
        h.div
          .class("entrance")
          .children(
            skip,
            StaffEntrance(h),
            h.div
              .class("entrance-page")
              .children(
                Ways(h, { props: waysOn, view: () => main.children(show(h, words, route)) }),
                h.footer
                  .class("foot")
                  .children(
                    Languages(h, words, StaffRoute.print(route)),
                    h.a.attr("href", site.sourceUrl).children(common.source),
                  ),
              ),
          ),
      );
    }

    const sections = Navigation.sectionsFor(session, site);
    const here = Navigation.hereIn(sections, route);
    const waiting: Record.ReadonlyRecord<string, number> = {
      ...Option.match(AsyncResult.value(h.queries.counts), {
        onNone: () => ({}),
        onSome: (counts) =>
          waitingOf(
            counts,
            Option.getOrElse(AsyncResult.value(h.queries.tickets), () => ({ waiting: 0 })),
          ),
      }),
      Queue: Number.sumAll(
        Array.map(
          Option.getOrElse(AsyncResult.value(h.queries.queue), () => []),
          ({ entries }) => entries,
        ),
      ),
    };
    /** How much waits on some pages. */
    const countOf = (pages: ReadonlyArray<Pick<Navigation.Entry, "tag">>) =>
      Number.sumAll(Array.getSomes(Array.map(pages, ({ tag }) => Record.get(waiting, tag))));
    const Count = (count: number) =>
      count > 0 &&
      h.span
        .class("count")
        .children(
          h.span.attr("aria-hidden", "true").children(words.format.number(count)),
          h.span.class("unseen").children(frame.waiting(words.format.number(count))),
        );

    const areaOf = ({ area, icon, pages }: Navigation.Section) => {
      const isHere = here?.area === area;
      const isUnfolded = unfolded === null ? isHere : unfolded === area;
      const isAlone = pages.length < 2;
      const list = h.id(`area-${area}`);
      return h.li
        .key(area)
        .class("area", isHere && "area-here", isUnfolded && "area-unfolded")
        .children(
          h.a
            .class("area-link")
            .attrs({ href: pages[0]?.href(), "aria-current": isHere && isAlone ? "page" : undefined })
            .children(
              Icon(h, icon),
              h.span.class("area-name").children(frame.areas[area]),
              Count(
                countOf(
                  Array.flatMap(pages, (one) => [one, ...Array.filter(one.beside, ({ tag }) => tag !== one.tag)]),
                ),
              ),
            ),
          !isAlone &&
            IconButton(h, {
              icon: isUnfolded ? "up" : "down",
              label: frame.areas[area],
              isBare: true,
              onPress: Message.Unfolded({ area }),
            }).attrs({ "aria-expanded": `${isUnfolded}`, "aria-controls": list }),
          !isAlone &&
            h.ul
              .id(list)
              .attr("aria-label", frame.areas[area])
              .children(
                ...Array.map(pages, (one) =>
                  h.li
                    .key(one.tag)
                    .children(
                      h.a
                        .attrs({ href: one.href(), "aria-current": here?.page.tag === one.tag ? "page" : undefined })
                        .children(Navigation.pageName(texts, one)),
                    ),
                ),
              ),
        );
    };

    const { entered, made } = Navigation.madeBy(session, route);
    const making = (some: typeof made) =>
      Array.isReadonlyArrayNonEmpty(some) &&
      MenuPart(
        h,
        null,
        ...Array.map(some, ({ href, icon, keys, tag }) =>
          MenuLink(h, { label: Navigation.nounOf(texts, tag), icon, href: href(), end: caps(keys) }).key(tag),
        ),
      );
    const failures = countOf([{ tag: "Health" }]);
    const isOpenToThem = Navigation.maySee(session, route._tag) && Navigation.isThere(site, route._tag);
    /**
     * The first page of the setup has all its places already, and what is about all of them needs the room. So does a mail
     * beside what is written for it.
     */
    const hasColumn =
      here?.area === "setup" &&
      Option.isSome(Navigation.setupOf(route)) &&
      route._tag !== "MailTemplate" &&
      route._tag !== "OwnTemplate";

    const office = () =>
      h.div.class("office").children(
        ToasterRelay(h, {}),
        skip,
        h.nav
          .class("sidebar")
          .attrs({ id: "menu", "aria-label": common.menu })
          .popover("auto", isMenuOpen)
          .on("toggle", ({ open }) => Message.ToggledMenu({ isOpen: open }))
          .children(
            h.div.class("sidebar-head").children(
              IconButton(h, {
                icon: "close",
                label: common.close,
                isBare: true,
                onPress: Message.ToggledMenu({ isOpen: false }),
              }),
              h.a.class("brand").attr("href", StaffRoute.Queue.href()).children(Sign(h), h.span(site.companyName)),
            ),
            h.ul.class("areas").children(...Array.map(sections, areaOf)),
          ),
        h.div.class("office-page").children(
          h.header.class("bar").children(
            IconButton(h, {
              icon: "menu",
              label: common.menu,
              isBare: true,
              onPress: Message.ToggledMenu({ isOpen: true }),
            }),
            h.span.class("bar-company").children(site.companyName),
            SearchField(h, {}),
            Array.isReadonlyArrayNonEmpty(made) &&
              h.div.class("create").children(
                Menu(h, {
                  props: { id: h.id("create"), label: frame.create, icon: "add", look: "side" },
                  slots: { button: null, entries: [making(made), making(entered)] },
                }),
              ),
            Notices(h, {}),
            AccountMenu(h, {
              props: {
                id: h.id("account"),
                realm: "staff",
                name: session.name,
                about: Array.contains(session.permissions, "all")
                  ? `${session.email} · ${texts.permissions.everything}`
                  : session.email,
                ...(session.picture === null ? {} : { picture: portraitAt(site, session.picture) }),
                links: Array.map(Navigation.ownFor(session), ({ href, icon, tag }) => ({
                  label: titles[tag],
                  icon,
                  href: href(),
                })),
                mode,
                hasSignOut: true,
              },
              slots: {
                first: null,
                more: MenuPart(
                  h,
                  null,
                  MenuButton(h, {
                    menu: h.id("account"),
                    label: frame.keys.title,
                    icon: "board",
                    end: withCommand(texts, session.system, "/"),
                    onPress: Message.ToggledKeys({ isOpen: true }),
                  }),
                  Navigation.maySee(session, "Health") &&
                    MenuLink(h, {
                      label: titles.Health,
                      icon: "server",
                      href: StaffRoute.Health.href(),
                      end: failures > 0 ? words.format.number(failures) : undefined,
                    }),
                  MenuLink(h, { label: common.source, icon: "external", href: site.sourceUrl }),
                ),
              },
              onEmit: {
                // All that is in it is there from the beginning.
                Opened: () => undefined,
                ChoseMode: ({ mode: chosen }) => Message.ChoseMode({ mode: chosen }),
                SignedOut: () => Message.SignedOut(),
              },
            }),
          ),
          session.looksAs !== null &&
            h.aside
              .class("notice notice-warn")
              .attr("aria-label", frame.looking.as(session.looksAs.name))
              .children(
                Icon(h, "eye"),
                h.p(frame.looking.as(session.looksAs.name)),
                LookButton(h, {
                  props: { subject: null, label: frame.looking.end, look: "side" },
                  onEmit: { Done: () => Message.LookedNormally() },
                }),
              ),
          site.isClosed &&
            h.aside
              .class("notice notice-warn")
              .attr("aria-label", frame.closed)
              .children(
                Icon(h, "warning"),
                h.p(frame.closed),
                Navigation.maySee(session, "Settings") &&
                  h.a
                    .attr("href", StaffRoute.Settings.href({ params: { section: "maintenance" } }))
                    .children(texts.settings.section.maintenance),
              ),
          Rights(h, {
            props: { granted: session.permissions, usual: usualOn(route) },
            view: () =>
              Around(h, {
                props: { shared: isOpenToThem ? Navigation.sharedBy(texts, here, route, session) : null },
                view: () =>
                  Ways(h, {
                    props: waysOn,
                    view: () =>
                      main.class(hasColumn && "content-setup").children(
                        Path(h, words, Navigation.above(texts, here, route)),
                        hasColumn && SetupColumn(h, { props: { route } }),
                        isOpenToThem
                          ? show(h, words, route)
                          : Page(h, {
                              key: "forbidden",
                              props: { title: common.forbiddenPage },
                              view: (page) =>
                                h.section.class("stack stack-l").children(
                                  page.title(h.h1),
                                  Figures(h, [
                                    [
                                      frame.forbidden.needed,
                                      words.format.list(
                                        Array.map(needsOf(route._tag), (needed) => neededName(texts, needed)),
                                      ),
                                    ],
                                    [frame.forbidden.address, path],
                                  ]),
                                ),
                            }),
                      ),
                  }),
              }),
          }),
        ),
        KeyList(
          h,
          words,
          texts,
          { route, session },
          {
            isOpen: areKeysOpen,
            onClosed: Message.ToggledKeys({ isOpen: false }),
          },
        ),
        Confirm(h, { props: { realm: "staff" } }),
        SessionOver(h, { props: { door: StaffRoute.SignIn.href({ search: { next: StaffRoute.print(route) } }) } }),
      );
    return Telling(h, words, takeBack, office);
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
  Around,
  Side,
  Answering.Answering,
  Address.layer,
  GetCounts.layer,
  CountQueue.layer,
  CountTickets.layer,
  FindEverything.layer,
  LookNormally.layer,
  Answering.layer.pipe(Layer.provideMerge(Undo.layer)),
  GoingOn.layer,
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
