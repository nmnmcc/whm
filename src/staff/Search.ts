/**
 * The one search that finds everything, in the bar above every page. While
 * someone types it shows what it finds, and the pages whose names fit. On a
 * narrow window it is an icon that opens a view of the whole window. Without
 * scripts, and for those who want to see more, it leads to a page with the
 * results.
 */
import { LinkIconButton } from "@nmnmcc/material/IconButton";
import { Search, type SearchSuggestion } from "@nmnmcc/material/Search";
import { Array, Option, pipe, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { Words } from "#components/Words";
import { type Hit, type HitKind, isEnough } from "#domain/Search";

import { queries } from "./Client.ts";
import { kindNames, shown } from "./Hits.ts";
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
  Submitted: {},
  Measured: { isWide: Schema.Boolean },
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

const icons: Readonly<Record<HitKind, string>> = {
  Customer: "person",
  Contact: "contact_mail",
  Service: "dns",
  Domain: "language",
  Invoice: "receipt_long",
  Order: "shopping_bag",
  Quote: "request_quote",
  Ticket: "support_agent",
  Project: "assignment",
  Server: "storage",
  Payment: "payments",
  Card: "credit_card",
  Mistake: "bug_report",
};

/** Where a window is wide enough for the bar, as in the frame. */
const wide = "(width >= 600px)";

export const SearchField = Html.component({
  name: "SearchField",
  model: Schema.Struct({
    text: Schema.String,
    isOpen: Schema.Boolean,
    /** Unknown until scripts run. Until then the search is a link to its page. */
    isWide: Schema.NullOr(Schema.Boolean),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    found: {
      query: FindEverything,
      args: ({ model: { text } }) => (isEnough(text) ? { query: { q: String.trim(text), each: 5 } } : undefined),
      debounce: "150 millis",
    },
  },
}).make({
  init: () => ({ text: "", isOpen: false, isWide: null }),
  update: {
    Typed: ($, { text }) => ({ ...$.model, text }),
    Opened: ($) => ({ ...$.model, isOpen: true }),
    Closed: ($) => ({ ...$.model, isOpen: false }),
    Picked: ($, { href }) =>
      Option.match(StaffRoute.parse(href), {
        onNone: () => $.model,
        onSome: (route) =>
          $.set({ ...$.model, text: "", isOpen: false }).run(Router.push(StaffRoute, route).pipe(Command.asNoop)),
      }),
    Submitted: ($) =>
      Option.match(StaffRoute.parse(StaffRoute.Search.href({ search: { q: String.trim($.model.text) } })), {
        onNone: () => $.model,
        onSome: (route) =>
          $.set({ ...$.model, isOpen: false }).run(Router.push(StaffRoute, route).pipe(Command.asNoop)),
      }),
    Measured: ($, { isWide }) => ({ ...$.model, isWide }),
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery(wide, (isWide) => Message.Measured({ isWide })),
    HtmlSubscription.shortcuts([
      { key: "/", message: Message.Opened() },
      { key: "k", mod: true, message: Message.Opened(), whileTyping: true },
    ]),
  ],
  view: (h, { isOpen, isWide, text }) => {
    const { texts, visit, words } = h.reads;
    const { common } = words.messages;
    const own = texts.search;
    const { found } = h.queries;
    const fits = has(text);
    const typed = String.trim(text);

    const pages: ReadonlyArray<SearchSuggestion> =
      visit.session === null || typed === ""
        ? []
        : pipe(
            [
              ...Array.flatMap(Navigation.sectionsFor(visit.session, visit.site), ({ area, entries }) =>
                area === "setup" ? [] : Array.map(entries, ({ href, tag }) => ({ href, label: texts.titles[tag] })),
              ),
              ...Array.flatMap(Navigation.setupFor(visit.session, visit.site), ({ places }) =>
                Array.map(places, (place) => ({ href: place.href, label: Navigation.placeName(texts, place) })),
              ),
              ...Array.map(Navigation.ownFor(visit.session), ({ href, tag }) => ({ href, label: texts.titles[tag] })),
            ],
            Array.filter(({ label }) => fits(label)),
            Array.dedupeWith((one, other) => one.href() === other.href()),
            Array.take(4),
            Array.map(({ href, label }) => ({
              value: href(),
              label,
              supportingText: own.pages,
              icon: "arrow_forward",
            })),
          );
    const names = kindNames(texts);
    const show = shown(words);
    const hits = pipe(
      isEnough(text) ? Option.getOrElse(AsyncResult.value(found), () => []) : [],
      Array.flatMap(({ entries }) => entries),
      Array.map((hit: Hit): SearchSuggestion => {
        const { about, href, name } = show(hit);
        return {
          value: href,
          label: name,
          supportingText: Array.join(Array.filter([names[hit._tag], about], String.isNonEmpty), " · "),
          icon: icons[hit._tag],
        };
      }),
      // Until the answer to the last letter is there, nothing is offered that it would not have.
      Array.filter(({ label, supportingText = "" }) => !found.waiting || fits(`${label} ${supportingText}`)),
    );
    const suggestions = Array.dedupeWith([...pages, ...hits], (one, other) => one.value === other.value);
    const said = typed === "" ? own.what : found.waiting ? common.loading : isEnough(text) ? own.nothing : own.tooShort;
    const page = StaffRoute.Search.href(typed === "" ? {} : { search: { q: typed } });

    const search = (layout: "docked" | "fullScreen") =>
      Search(h, {
        key: `search-${layout}`,
        label: own.label,
        query: text,
        open: isOpen,
        layout,
        suggestions,
        emptyText: said,
        statusText: (count) => own.found(words.format.count(count)),
        backLabel: common.back,
        clearLabel: common.clear,
        content: isEnough(text) ? [h.a.attr("href", page).children(own.all)] : [],
        onRequestOpen: Message.Opened(),
        onRequestClose: Message.Closed(),
        onUpdate: (next) => Message.Typed({ text: next }),
        onPick: (href) => Message.Picked({ href }),
        onSubmit: () => Message.Submitted(),
      });
    const icon = LinkIconButton(h, { icon: "search", ariaLabel: own.label, href: page });

    if (isWide === null) return icon;
    if (isWide) return search("docked");
    return h.div.children(
      icon.on("click", () => Message.Opened(), { preventDefault: true }),
      isOpen && search("fullScreen"),
    );
  },
});
