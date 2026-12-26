/** Another domain for a website: one that is registered, comes here or is here already, with where it goes on to. */
import { Array, Match, Option, pipe, Result, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Radios, SelectField } from "#components/Control";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Missing } from "#components/Missing";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { WantedDomain, wholeName } from "#domain/DomainIdeas";
import { DomainId } from "#domain/Ids";
import { Currency } from "#domain/Money";
import * as Problem from "#domain/Problem";
import { OwnServiceView } from "#domain/Services";
import { FoundDomain, type FoundSoFar } from "#domain/Store";
import { type HostName, isInternational } from "#domain/Text";
import { DomainKind } from "#domain/Vocabulary";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListDomains } from "../domains/Queries.ts";
import { canBring, canOrder, firstTerm, newPrice, StateCell, termPrice } from "../store/Domains.ts";
import { FollowDomains, lookOf } from "../store/Queries.ts";
import { SearchForm } from "../store/SearchForm.ts";
import { LeadOn } from "./LeadOn.ts";
import { LeadOrder } from "./LeadOrder.ts";
import { GetSite } from "./Queries.ts";
import { rightsOf } from "./Rights.ts";

const Source = Schema.Literals(["register", "transfer", "own"]);
type Source = typeof Source.Type;

/** A domain that can be ordered, as its registry has answered. */
const Orderable = Schema.Struct({ kind: DomainKind, currency: Currency, found: FoundDomain });

const decode = Schema.decodeUnknownResult(WantedDomain, { reportInput: true });
const wishOf = (name: string | undefined) => Result.getSuccess(decode(name));
const wholeOf = (name: string | undefined): HostName | null =>
  Option.getOrNull(Option.flatMap(wishOf(name), wholeName));

const Adding = Html.component({
  name: "AddingDomain",
  props: Schema.Struct({
    service: OwnServiceView,
    /** What is looked for, as it was typed. */
    sought: Schema.optionalKey(Schema.String),
  }),
  model: Schema.Struct({
    /** Where the domain is to come from. As long as nobody has said that, it is what is likely. */
    source: Schema.NullOr(Source),
    /** Which of those of the account. */
    own: Schema.NullOr(DomainId),
    /** What was ordered, until its payment or its order opens. By then others are told that the name is taken. */
    ordered: Schema.NullOr(Orderable),
  }),
  message: UiSchema.TaggedEnum({
    Sourced: { source: Source },
    Picked: { id: DomainId },
    Ordered: { ordered: Orderable },
  }),
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    found: {
      query: FollowDomains,
      dropPrevious: true,
      args: ({ props: { sought }, reads: { visit } }) =>
        pipe(
          wishOf(sought),
          Option.map((wanted) => ({
            ...lookOf(visit.reading),
            wanted,
            // Whoever knows the whole name wants to know of no other.
            ...(wanted.extension === null ? {} : { extension: wanted.extension }),
          })),
          Option.getOrUndefined,
        ),
    },
    latest: { query: ListDomains, args: () => ({ query: { status: "active" as const } }) },
    /** The one that is looked for, which is not among the latest of an account with many. */
    same: {
      query: ListDomains,
      args: ({ props: { sought } }) => {
        const name = wholeOf(sought);
        return name === null ? undefined : { query: { status: "active" as const, search: name } };
      },
    },
  },
})
  .make({
    init: () => ({ source: null, own: null, ordered: null }),
    update: {
      Sourced: ($, { source }) => ({ ...$.model, source }),
      Picked: ($, { id }) => ({ ...$.model, own: id }),
      Ordered: ($, { ordered }) => ({ ...$.model, ordered }),
    },
    view: (h, model) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { newDomain: own } = texts.services;
      const { domain: domainTexts } = texts.store;
      const { service, sought = "" } = h.props;
      const { domain: site } = service;
      const rights = rightsOf(visit, service);
      if (site === null || !rights.addsDomains) return Missing(h, {});
      const here = (name?: string) =>
        CustomerRoute.NewSiteDomain.href({ params: { domain: site }, search: name === undefined ? {} : { name } });
      const title = texts.titles.NewSiteDomain;

      const whole = wholeOf(sought);
      const problem =
        sought === ""
          ? undefined
          : pipe(
              Result.getFailure(decode(sought)),
              Option.flatMap(({ issue }) => Array.head([...Problem.ofIssue(issue).values()])),
              Option.map((one) => Match.valueTags(one, common.problem(format))),
              Option.getOrUndefined,
            );

      const entries = Array.flatMap([h.queries.same, h.queries.latest], (all) =>
        Option.match(AsyncResult.value(all), { onNone: () => [], onSome: Struct.get("entries") }),
      );
      const held = rights.may("domains.change")
        ? pipe(
            entries,
            Array.filter(({ name }) => name !== site),
            Array.dedupeWith((one, other) => one.id === other.id),
          )
        : [];
      const same = Array.findFirst(held, ({ name }) => name === whole);

      /** The one that is looked for, once its registry has answered. */
      const found = pipe(
        AsyncResult.value(h.queries.found),
        Option.flatMap(({ awaited, currency, domains }) =>
          Option.map(
            Array.findFirst(domains, ({ name }) => name === whole && !Array.contains(awaited, name)),
            (one) => ({ currency, one }),
          ),
        ),
      );
      const isOpen: Readonly<Record<Source, boolean>> = {
        register: rights.may("orders") && Option.exists(found, ({ one }) => canOrder(one)),
        transfer: rights.may("orders") && Option.isNone(same) && Option.exists(found, ({ one }) => canBring(one)),
        own: Array.isReadonlyArrayNonEmpty(held),
      };
      const likely: Source | null = Option.isSome(same)
        ? "own"
        : isOpen.register
          ? "register"
          : isOpen.transfer
            ? "transfer"
            : null;
      const source = model.ordered?.kind ?? (model.source !== null && isOpen[model.source] ? model.source : likely);
      const chosen = pipe(
        Array.findFirst(held, ({ id }) => id === model.own),
        Option.orElse(() => same),
        Option.orElse(() => Array.head(held)),
      );

      const priceOf = (currency: Currency, one: FoundDomain): string => {
        if (!canBring(one)) return newPrice(words, texts.store, currency, one) ?? "–";
        const { extension } = one;
        return Option.match(extension === null ? Option.none() : firstTerm(extension.prices, "transfer"), {
          onNone: () => "–",
          onSome: (term) => termPrice(words, texts.store, currency, term),
        });
      };
      const Finds = ({ awaited, currency, domains }: FoundSoFar) =>
        Table(h, words, {
          rows: domains,
          key: ({ name }) => name,
          empty: { add: null },
          isNarrow: true,
          columns: [
            {
              name: domainTexts.name,
              cell: ({ name }) =>
                whole === null ? h.a.attr("href", here(name)).children(format.host(name)) : h.b(format.host(name)),
            },
            ...(Array.some(domains, ({ name }) => isInternational(name))
              ? [
                  {
                    name: domainTexts.code,
                    cell: ({ name }: FoundDomain) => (isInternational(name) ? h.code(name) : "–"),
                  },
                ]
              : []),
            {
              name: domainTexts.state,
              cell: (one) => StateCell(h, words, texts.store, one, Array.contains(awaited, one.name)),
            },
            { name: texts.services.list.price, cell: (one) => priceOf(currency, one), isNumber: true },
          ],
        });

      const rest = () => {
        const website = { site, serviceId: service.id, hasMail: rights.mail };
        if (source === "own") {
          return Option.match(chosen, {
            onNone: () => null,
            onSome: ({ id, name }) => LeadOn(h, { key: id, props: { ...website, id, name } }),
          });
        }
        if (source === null) return null;
        const orderable = Option.orElse(Option.fromNullOr(model.ordered), () =>
          Option.map(found, ({ currency, one }) => ({ kind: source, currency, found: one })),
        );
        return Option.match(orderable, {
          onNone: () => null,
          onSome: (ordered) =>
            LeadOrder(h, {
              key: `${ordered.kind} ${ordered.found.name}`,
              props: { ...website, ...ordered },
              onEmit: { Placed: () => ({ _tag: "Ordered" as const, ordered }) },
            }),
        });
      };

      return Page(h, {
        props: { title, headTitle: texts.domains.pageOf(title, format.host(site)), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            h.div.class("form-beside").children(
              h.div.class("stack stack-l").children(
                Part(
                  h,
                  { title: domainTexts.name },
                  SearchForm(h, words, texts, { action: here(), name: sought, problem }),
                  Option.isSome(wishOf(sought)) &&
                    h.div.attr("aria-live", "polite").children(Loaded(h, words, h.queries.found, Finds)),
                ),
                h.section.class("stack").children(
                  Radios(h, words, {
                    id: h.id("source"),
                    name: "source",
                    label: own.source,
                    isRequired: true,
                    value: source,
                    options: [
                      { value: "register", label: vocabulary.domainKind.register, isOff: !isOpen.register },
                      { value: "transfer", label: vocabulary.domainKind.transfer, isOff: !isOpen.transfer },
                      {
                        value: "own",
                        label: domainTexts.sources.own,
                        isOff: !isOpen.own,
                        end:
                          held.length === 1
                            ? Array.join(
                                Array.map(held, ({ name }) => format.host(name)),
                                "",
                              )
                            : "",
                      },
                    ],
                    onPick: (picked) => ({ _tag: "Sourced" as const, source: picked }),
                  }),
                  source === "own" &&
                    held.length > 1 &&
                    SelectField(h, words, {
                      id: h.id("own"),
                      name: "own",
                      label: domainTexts.sources.own,
                      isRequired: true,
                      value: Option.getOrNull(Option.map(chosen, Struct.get("id"))),
                      options: Array.map(held, ({ id, name }) => ({ value: id, label: format.host(name) })),
                      onPick: (id) => ({ _tag: "Picked" as const, id }),
                    }),
                ),
              ),
              rest(),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([FollowDomains.layer, ListDomains.layer]));

export const NewSiteDomain = Html.component({
  name: "NewSiteDomain",
  props: Schema.Struct({ route: CustomerRoute.subset(["NewSiteDomain"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    site: { query: GetSite, args: ({ props: { route } }) => ({ params: { domain: route.params.domain } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { name } = h.props.route.search;
      return LoadedPage(h, h.reads.words, h.queries.site, (service) =>
        Adding(h, { props: { service, ...(name === undefined ? {} : { sought: name }) } }),
      );
    },
  })
  .pipe(Component.provide(GetSite.layer));
