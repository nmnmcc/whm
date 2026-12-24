/**
 * The one search that finds everything, in front of whatever page is open.
 * While someone types it shows what it finds, and the pages whose names fit.
 * Without scripts, and for those who want to see more, it leads to a page
 * with the results.
 */
import { Array, Option, pipe, Predicate, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Combobox } from "effect/ui/kit";

import { Icon, type IconName } from "#components/Icon";
import { Words } from "#components/Words";
import { type HitKind, isEnough } from "#domain/Search";

import { queries } from "./Client.ts";
import { going } from "./Going.ts";
import { HitBadge, kindNames, shown, summaryOf } from "./Hits.ts";
import * as Navigation from "./Navigation.ts";
import { StaffRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

export class FindEverything extends UiHttpApi.QueryService<FindEverything>()("staff/FindEverything", {
  ...queries,
  group: "overview",
  endpoint: "search",
}) {}

const Message = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  Opened: {},
  Closed: {},
  Picked: { href: Schema.String },
  /** Somebody wants all that there is, and not only the best of it. */
  Submitted: {},
});

/** What is compared in names of pages: neither capitals nor accents count. */
const plain = (text: string) => pipe(String.normalize("NFKD")(text), String.replace(/\p{M}/gu, ""), String.toLowerCase);

/** Whether a text has every word that someone has typed. */
const has = (search: string) => {
  const words = Array.filter(String.split(/\s+/)(plain(search)), String.isNonEmpty);
  return (text: string) => {
    const whole = plain(text);
    return Array.every(words, (word) => String.includes(word)(whole));
  };
};

const icons: Readonly<Record<HitKind, IconName>> = {
  Customer: "customer",
  Contact: "team",
  Service: "server",
  Domain: "domain",
  Invoice: "invoice",
  Order: "order",
  Quote: "file",
  Ticket: "ticket",
  Project: "board",
  Server: "server",
  Payment: "payment",
  Dispute: "warning",
  Card: "payment",
  Mistake: "bug",
};

export const SearchField = Html.component({
  name: "SearchField",
  model: Schema.Struct({ text: Schema.String, isOpen: Schema.Boolean }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    found: {
      query: FindEverything,
      args: ({ model: { text } }) => (isEnough(text) ? { query: { q: String.trim(text), each: 3 } } : undefined),
      debounce: "150 millis",
    },
  },
}).make({
  init: () => ({ text: "", isOpen: false }),
  update: ($, message) => {
    const leave = (href: string) =>
      Option.match(going(href), {
        onNone: () => $.model,
        onSome: (command) => $.set({ text: "", isOpen: false }).run(command),
      });
    return Message.match(message, {
      Typed: ({ text }) => ({ ...$.model, text }),
      Opened: () => ({ ...$.model, isOpen: true }),
      Closed: () => ({ ...$.model, isOpen: false }),
      Picked: ({ href }) => leave(href),
      Submitted: () => leave(StaffRoute.Search.href({ search: { q: String.trim($.model.text) } })),
    });
  },
  subscriptions: ({ model: { isOpen } }) => [
    HtmlSubscription.shortcuts([
      { key: "/", message: Message.Opened() },
      { key: "k", mod: true, message: Message.Opened(), whileTyping: true },
      // The field has keys of its own, and the form around it hears none of them.
      ...(isOpen
        ? [{ key: "Enter", mod: true, message: Message.Submitted(), whileTyping: true, whileModal: true }]
        : []),
    ]),
  ],
  view: (h, { isOpen, text }) => {
    const { texts, visit, words } = h.reads;
    const { common } = words.messages;
    const own = texts.search;
    const { found } = h.queries;
    const fits = has(text);
    const typed = String.trim(text);

    const pages =
      visit.session === null || typed === ""
        ? []
        : pipe(
            [
              ...Array.flatMap(Navigation.sectionsFor(visit.session, visit.site), ({ area, icon, pages: open }) =>
                Array.flatMap(open, (one) =>
                  Array.map(Navigation.allOf(one), ({ href, tag }) => ({
                    href,
                    icon,
                    label: texts.titles[tag],
                    about: texts.frame.areas[area],
                  })),
                ),
              ),
              ...Array.flatMap(Navigation.setupFor(visit.session, visit.site), ({ places }) =>
                Array.map(places, (place) => ({
                  href: place.href,
                  icon: place.icon,
                  label: Navigation.placeName(texts, place),
                  about: texts.frame.areas.setup,
                })),
              ),
              ...Array.map(Navigation.ownFor(visit.session), ({ href, icon, tag }) => ({
                href,
                icon,
                label: texts.titles[tag],
                about: common.account,
              })),
            ],
            Array.filter(({ label }) => fits(label)),
            Array.dedupeWith((one, other) => one.href() === other.href()),
            Array.take(5),
            Array.map(({ about, href, icon, label }) => ({
              value: href(),
              label,
              group: own.pages,
              icon,
              about,
              state: null,
            })),
          );
    const names = kindNames(texts);
    const show = shown(words);
    const kinds = isEnough(text) ? Option.getOrElse(AsyncResult.value(found), () => []) : [];
    const hits = pipe(
      kinds,
      Array.flatMap(({ entries, kind }) =>
        Array.map(entries, (hit) => {
          const { href, name } = show(hit);
          return {
            value: href,
            label: name,
            group: names[kind],
            icon: icons[kind],
            about: summaryOf(words, hit),
            state: HitBadge(h, words, hit),
          };
        }),
      ),
      // Until the answer to the last letter is there, nothing is offered that it would not have.
      Array.filter(({ about, group, label }) => !found.waiting || fits(`${label} ${group} ${about}`)),
    );
    const items = Array.dedupeWith([...pages, ...hits], (one, other) => one.value === other.value);
    const of = new Map(Array.map(items, (item) => [item.value, item] as const));
    const said = found.waiting ? common.loading : isEnough(text) ? own.nothing : own.tooShort;
    const page = StaffRoute.Search.href(typed === "" ? {} : { search: { q: typed } });

    return h.div.class("search").children(
      h.a
        .class("search-open")
        .attrs({ href: page, "aria-keyshortcuts": "Control+K Meta+K /" })
        .on("click", Message.Opened(), { preventDefault: true })
        .children(Icon(h, "search"), h.span(own.label), h.kbd("⌘ K")),
      h.dialog
        .class("panel palette")
        .attr("aria-label", own.label)
        .modal(isOpen)
        .on("cancel", Message.Closed())
        .children(
          Combobox(h, {
            props: {
              open: false,
              inline: true,
              value: null,
              items: Array.map(items, ({ group, label, value }) => ({ group, label, value })),
              inputValue: text,
              autoHighlight: true,
              filter: "none",
            },
            onEmit: {
              Picked: ({ value }) => (Predicate.isString(value) ? Message.Picked({ href: value }) : undefined),
              RequestedInputValue: ({ inputValue, reason }) =>
                reason === "input-change" || reason === "input-clear" ? Message.Typed({ text: inputValue }) : undefined,
              RequestedOpen: () => undefined,
              RequestedClose: () => undefined,
              Highlighted: () => undefined,
              Settled: () => undefined,
            },
            view: (combobox) =>
              h.form
                .class("palette-form")
                .attrs({ method: "get", action: StaffRoute.Search.href() })
                .on("submit", Message.Submitted())
                .children(
                  h.div.class("palette-head").children(
                    Icon(h, "search"),
                    combobox.input(
                      h.input.attrs({
                        type: "search",
                        name: "q",
                        "aria-label": own.label,
                        autofocus: isOpen ? "" : undefined,
                      }),
                    ),
                    h.button
                      .class("tag")
                      .attrs({ type: "button", "aria-label": common.close })
                      .on("click", Message.Closed())
                      .children("Esc"),
                  ),
                  combobox.empty(h.div.class("palette-empty")).children(typed === "" ? null : said),
                  combobox.list(h.div.class("palette-list")).children(
                    ...Array.map(combobox.groups, ({ items: some, key: group = "" }) =>
                      combobox.group({ element: h.div, group }).children(
                        combobox.groupLabel({ element: h.div.class("menu-title"), group }).children(group),
                        ...Array.flatMap(some, ({ label, value }) => {
                          const item = of.get(value);
                          return item === undefined
                            ? []
                            : [
                                combobox
                                  .item({ element: h.div, value })
                                  .class("palette-entry")
                                  .children(
                                    Icon(h, item.icon),
                                    h.span.class("palette-name").children(label),
                                    h.span.class("palette-about").children(item.about),
                                    item.state,
                                  ),
                              ];
                        }),
                      ),
                    ),
                  ),
                  combobox
                    .status(h.div.class("unseen"))
                    .children(typed === "" ? null : own.found(words.format.count(items.length))),
                  isEnough(text) &&
                    h.button.class("palette-all").attr("type", "submit").children(own.all, h.kbd("⌘ Enter")),
                ),
          }),
        ),
    );
  },
});
