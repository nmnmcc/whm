/** What the registry says of a name, and what whoever wants it can do: bring it here, or hear of the day on which it is free. */
import { Array, Match, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Path } from "#components/Place";
import { Figures, Head, Part } from "#components/Record";
import { Empty, Facts } from "#components/Show";
import { RawAnswer, recordFacts } from "#components/Whois";
import { Words } from "#components/Words";
import { extensionOf } from "#domain/Text";
import { type DomainRecord, transferChecks } from "#domain/Whois";

import * as Navigation from "../../Navigation.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { firstTerm, StateOf, termPrice } from "./Domains.ts";
import { ListExtensions, listLookOf, LookUpDomain } from "./Queries.ts";
import { WatchName } from "./WatchName.ts";

export const Whois = Html.component({
  name: "Whois",
  props: Schema.Struct({ route: CustomerRoute.subset(["Whois"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    record: { query: LookUpDomain, args: ({ props }) => ({ params: props.route.params }) },
    extensions: { query: ListExtensions, args: ({ reads }) => ({ query: listLookOf(reads.visit.reading) }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { store } = texts;
      const { name } = h.props.route.params;
      const { whois } = words.messages.registry;
      const host = words.format.host(name);

      /** What it costs here in the first term, if it is on sale for that. */
      const priceOf = (kind: "register" | "transfer") =>
        pipe(
          AsyncResult.value(h.queries.extensions),
          Option.flatMap(({ currency, extensions }) =>
            pipe(
              Array.findFirst(extensions, ({ extension }) => Option.contains(extensionOf(name), extension)),
              Option.flatMap(({ prices }) => firstTerm(prices, kind)),
              Option.map((term) => termPrice(words, store, currency, term)),
            ),
          ),
        );
      const Order = (kind: "register" | "transfer") =>
        Option.match(priceOf(kind), {
          onNone: () => null,
          onSome: (price) =>
            LinkButton(h, {
              label: store.domain.whoisWays[kind](price),
              look: "main",
              href: CustomerRoute.DomainSearch.href({
                search: { name: host, ...(kind === "transfer" ? { transfer: name } : {}) },
              }),
            }),
        });

      const About = (record: DomainRecord) =>
        Match.valueTags(record, {
          Unregistered: () => Empty(h, { text: whois.unregistered }),
          Unknown: () => Empty(h, { text: whois.unknown }),
          Written: ({ answer }) => RawAnswer(h, words, answer),
          Registered: (found) => {
            const stuck = Array.findFirst(transferChecks(found, words.today), ({ isPassed }) => !isPassed);
            return h.div.class("stack stack-l").children(
              Figures(h, [
                [whois.expiresOn, found.expiresOn === null ? null : words.format.day(found.expiresOn)],
                [whois.registrar, found.registrar ?? whois.hidden],
                [whois.registrant, found.registrant ?? whois.hidden],
                [
                  whois.transfer,
                  Option.match(stuck, {
                    onNone: () => whois.movable.yes,
                    onSome: ({ check }) => (check === "lock" ? whois.movable.locked : whois.movable.no),
                  }),
                ],
              ]),
              h.div
                .class("columns columns-l")
                .children(
                  Part(h, { title: store.domain.whois }, Facts(h, recordFacts(h, words, found))),
                  RawAnswer(h, words, found.answer),
                ),
            );
          },
        });

      const known = Option.map(AsyncResult.value(h.queries.record), ({ _tag }) => _tag);
      const isFree = Option.contains(known, "Unregistered");
      const isTaken = Option.contains(known, "Registered") || Option.contains(known, "Written");
      return Page(h, {
        props: { title: host, headTitle: whois.title(host) },
        view: (page) =>
          h.section.class("stack stack-l").children(
            h.div.class("stack").children(
              Path(h, words, [
                {
                  label: Navigation.nameOf(texts, visit.session, "DomainSearch"),
                  href: CustomerRoute.DomainSearch.href(),
                },
              ]),
              Head(h, {
                title: page.title(h.h1),
                state: isFree ? StateOf(h, store, "available") : isTaken && StateOf(h, store, "taken"),
                actions: [
                  isFree && Order("register"),
                  isTaken && Order("transfer"),
                  isTaken && WatchName(h, { props: { name } }),
                ],
              }),
            ),
            h.div.attr("aria-live", "polite").children(Loaded(h, words, h.queries.record, About)),
          ),
      });
    },
  })
  .pipe(Component.provide([LookUpDomain.layer, ListExtensions.layer]));
