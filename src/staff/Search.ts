/**
 * The one field that finds everything, beside every page. While someone types
 * it shows what it finds, and the pages whose names fit. Without scripts, and
 * for those who want to see more, it leads to a page with the results.
 */
import { Array, Option, pipe, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html";
import { Combobox } from "effect/ui/kit";

import { Words } from "#components/Words";
import { type Hit, isEnough } from "#domain/Search";

import { queries } from "./Client.ts";
import { HitBadge, kindNames, shown } from "./Hits.ts";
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
  Toggled: { isOpen: Schema.Boolean },
  Picked: { href: Schema.String },
  Called: {},
  MovedFocus: {},
});

const Field = Html.ref("Field", "input");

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

interface Choice {
  readonly value: string;
  readonly label: string;
  readonly about: string;
  readonly hit: Hit | null;
}

export const SearchField = Html.component({
  name: "SearchField",
  model: Schema.Struct({ text: Schema.String, isOpen: Schema.Boolean }),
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
  init: () => ({ text: "", isOpen: false }),
  update: {
    Typed: (_, { text }) => ({ text, isOpen: String.trim(text) !== "" }),
    Toggled: ($, { isOpen }) => ({ ...$.model, isOpen: isOpen && String.trim($.model.text) !== "" }),
    Picked: ($, { href }) =>
      Option.match(StaffRoute.parse(href), {
        onNone: () => $.model,
        onSome: (route) =>
          $.set({ text: "", isOpen: false }).run(
            Router.push(StaffRoute, route).pipe(Command.asNoop),
            // The keys are for the page again that comes.
            HtmlCommand.blur(Field, () => Message.MovedFocus()),
          ),
      }),
    Called: ($) => $.run(HtmlCommand.select(Field, () => Message.MovedFocus())),
    MovedFocus: ($) => $.model,
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      { key: "/", message: Message.Called() },
      { key: "k", mod: true, message: Message.Called(), whileTyping: true },
    ]),
  ],
  view: (h, { isOpen, text }) => {
    const { texts, visit, words } = h.reads;
    const { common } = words.messages;
    const own = texts.search;
    const { found } = h.queries;
    const fits = has(text);

    const pages: ReadonlyArray<Choice> =
      visit.session === null
        ? []
        : pipe(
            Navigation.sectionsFor(visit.session),
            Array.flatMap(({ entries }) => entries),
            Array.appendAll(Navigation.own),
            Array.map(({ href, tag }) => ({ value: href(), label: texts.titles[tag], about: "", hit: null })),
            Array.filter(({ label }) => fits(label)),
            Array.take(4),
          );
    const names = kindNames(texts);
    const show = shown(words);
    const groups = [
      { name: own.pages, choices: pages },
      ...Array.map(isEnough(text) ? Option.getOrElse(AsyncResult.value(found), () => []) : [], (group) => ({
        name: names[group.kind],
        choices: pipe(
          group.entries,
          Array.map((hit): Choice => {
            const { about, href, name } = show(hit);
            return { value: href, label: name, about, hit };
          }),
          // Until the answer to the last letter is there, nothing is offered that it would not have.
          Array.filter(({ about, label }) => !found.waiting || fits(`${label} ${about}`)),
        ),
      })),
    ];
    const all = Array.flatMap(groups, ({ choices: some }) => some);
    const choices = Array.dedupeWith(all, (one, other) => one.value === other.value);
    const said = found.waiting ? common.loading : isEnough(text) ? own.nothing : own.tooShort;

    return h.form
      .attrs({ method: "get", action: StaffRoute.Search.href(), role: "search", "aria-label": own.label })
      .children(
        Combobox(h, {
          props: {
            open: isOpen,
            inputValue: text,
            items: choices,
            filter: "none",
            autoHighlight: true,
            openOnInputClick: false,
          },
          onEmit: {
            RequestedOpen: () => Message.Toggled({ isOpen: true }),
            RequestedClose: () => Message.Toggled({ isOpen: false }),
            RequestedInputValue: ({ inputValue, reason }) =>
              reason === "input-change" || reason === "escape-key" ? Message.Typed({ text: inputValue }) : undefined,
            Picked: ({ value }) => (String.isString(value) ? Message.Picked({ href: value }) : undefined),
            Highlighted: () => undefined,
            Settled: () => undefined,
          },
          view: (combobox) =>
            h.div.class("field").children(
              combobox.input(
                h.input.ref(Field).attrs({
                  type: "search",
                  name: "q",
                  maxlength: "200",
                  placeholder: own.label,
                  title: own.keys,
                  "aria-label": own.label,
                  "aria-keyshortcuts": "/ Control+K Meta+K",
                }),
              ),
              combobox.positioner(h.div).children(
                combobox.popup(h.div.class("card stack choices")).children(
                  combobox.status(h.div).children(Array.isReadonlyArrayEmpty(choices) ? said : null),
                  combobox.list(h.div).children(
                    ...Array.flatMap(groups, ({ choices: some, name }) =>
                      Array.isReadonlyArrayEmpty(some)
                        ? []
                        : [
                            h.div
                              .key(name)
                              .attrs({ role: "group", "aria-label": name })
                              .children(
                                h.div.class("faint small").attr("aria-hidden", "true").children(name),
                                ...Array.map(some, ({ about, hit, label, value }) =>
                                  combobox
                                    .item({ element: h.div.key(value).class("row-apart"), value })
                                    .children(
                                      h.div(h.div(label), h.div.class("faint small").children(about)),
                                      hit === null ? null : HitBadge(h, words, hit),
                                    ),
                                ),
                              ),
                          ],
                    ),
                  ),
                ),
              ),
            ),
        }),
      );
  },
});
