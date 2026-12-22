/** Finds a domain that can still be had, and brings one here that someone has elsewhere. */
import { Button } from "@nmnmcc/material/Button";
import { Array, Match, Option, pipe, Result, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Filter, FilterChoice } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { KeptDomain } from "#domain/Cart";
import { WantedDomain, wholeName } from "#domain/DomainIdeas";
import * as Problem from "#domain/Problem";
import type { FoundDomain, Narrowing, StoreExtension } from "#domain/Store";

import { Basket, Change, changing } from "../../Basket.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Currencies } from "./Currencies.ts";
import { canOrder, DomainForm, Finds, PriceList, TermFields, usualDomain } from "./Domains.ts";
import { FindDomains, ListExtensions, lookOf, SuggestDomains } from "./Queries.ts";
import { SearchForm } from "./SearchForm.ts";
import { Trial } from "./Trial.ts";

const Message = UiSchema.TaggedEnum({ Took: { domains: Schema.Array(KeptDomain) } });

/** What a search in the address is narrowed down to. */
const narrowed = (search: Narrowing): Narrowing => Struct.pick(search, ["category", "extension", "longest"]);

/** The lengths to choose from for the longest names. */
const lengths = [6, 8, 10, 12, 15, 20];

const decode = Schema.decodeUnknownResult(WantedDomain, { reportInput: true });
const filled = Form.filled(KeptDomain);

export const DomainSearch = Html.component({
  name: "DomainSearch",
  props: Schema.Struct({ route: CustomerRoute.subset(["DomainSearch"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  // What was found for another search never stands beside what is found for this one: the two answers come one after
  // the other, and the list that they make would hold names that the search rules out.
  queries: {
    found: {
      query: FindDomains,
      dropPrevious: true,
      args: ({ props, reads }) =>
        pipe(
          Result.getSuccess(decode(props.route.search.name)),
          Option.map((wanted) => ({
            query: { ...lookOf(reads.visit.reading), wanted, ...narrowed(props.route.search) },
          })),
          Option.getOrUndefined,
        ),
    },
    ideas: {
      query: SuggestDomains,
      dropPrevious: true,
      args: ({ props, reads }) =>
        pipe(
          Result.getSuccess(decode(props.route.search.name)),
          Option.map((wanted) => ({
            query: { ...lookOf(reads.visit.reading), wanted, ...narrowed(props.route.search) },
          })),
          Option.getOrUndefined,
        ),
    },
    extensions: { query: ListExtensions, args: ({ reads }) => ({ query: lookOf(reads.visit.reading) }) },
  },
})
  .make({
    init: () => null,
    update: { Took: ($, { domains }) => $.send(Basket, changing(Change.Added({ items: [], domains, renewals: [] }))) },
    view: (h) => {
      const { basket, texts, visit, words } = h.reads;
      const { store } = texts;
      const { domain } = store;
      const { common } = words.messages;
      const look = lookOf(visit.reading);
      const { category, extension: ending, longest, name, transfer } = h.props.route.search;
      const narrowing = narrowed(h.props.route.search);

      const wanted = decode(name);
      /** What is wrong with what was typed, if it cannot be a name. */
      const problem =
        name === undefined || name === ""
          ? undefined
          : pipe(
              Result.getFailure(wanted),
              Option.flatMap(({ issue }) => Array.head([...Problem.ofIssue(issue).values()])),
              Option.map((one) => Match.valueTags(one, common.problem(words.format))),
              Option.getOrUndefined,
            );

      const isWritten = (host: FoundDomain["name"]) =>
        Option.contains(Option.flatMap(Result.getSuccess(wanted), wholeName), host);

      const action = (found: FoundDomain) => {
        const { extension, name: host, state } = found;
        if (Array.some(basket.contents.domains, (one) => one.name === host)) {
          return h.a.attr("href", CustomerRoute.Cart.href()).children(store.cart.inside);
        }
        if (state === "premium" && !canOrder(found))
          return h.a.attr("href", CustomerRoute.NewTicket.href()).children(domain.ask);
        if (extension === null) return null;
        const comesOver = Array.some(extension.prices, (price) => price.transfer !== null);
        return h.span.class("row").children(
          canOrder(found) &&
            Button(h, {
              label: store.put,
              color: "outlined",
              onPress: Message.Took({ domains: [usualDomain(host, "register")] }),
            }),
          // A name that was not asked for is hardly one that someone has.
          (state === "taken" || (state === "unknown" && isWritten(host))) &&
            comesOver &&
            h.a
              .attr("href", CustomerRoute.DomainSearch.href({ search: { ...narrowing, name, transfer: host } }))
              .children(domain.bring),
          state === "taken" &&
            h.a.attr("href", CustomerRoute.Whois.href({ params: { name: host } })).children(domain.whois),
        );
      };

      const ideas = Option.match(AsyncResult.value(h.queries.ideas), {
        onNone: () => [],
        onSome: Struct.get("domains"),
      });
      const isListed = ({ categories }: StoreExtension) =>
        category === undefined || Array.contains(categories, category);
      /** What names can end with that are found within the category. */
      const endings = Option.match(AsyncResult.value(h.queries.extensions), {
        onNone: () => [],
        onSome: ({ extensions }) => Array.map(Array.filter(extensions, isListed), Struct.get("extension")),
      });

      return Page(h, {
        props: { title: texts.titles.DomainSearch, description: domain.about(visit.site.companyName) },
        view: (page) =>
          h.section.class("stack stack-l").children(
            h.div
              .class("row-apart")
              .children(page.title(h.h1), Currencies(h, words, store, visit, CustomerRoute.print(h.props.route))),
            SearchForm(h, words, texts, { name, narrowing, problem }),
            transfer !== undefined &&
              h.section.class("card stack").children(
                h.h2(domain.transferTo(words.format.host(transfer), visit.site.companyName)),
                h.p(domain.transferHint),
                DomainForm(h, {
                  key: transfer,
                  props: {
                    success: store.cart.added,
                    subject: look,
                    initial: filled(usualDomain(transfer, "transfer")),
                  },
                  onEmit: { Sent: ({ result }) => Message.Took({ domains: result.domains }) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      TermFields(h, words, store, fields, look, {
                        kind: "transfer",
                        name: transfer,
                        years: fields.cell("years"),
                        authCode: fields.cell("authCode"),
                        extras: fields.cell("extras"),
                        language: fields.cell("language"),
                      }),
                      fields.submit(store.put),
                    );
                  },
                }),
              ),
            name !== undefined &&
              name !== "" &&
              problem === undefined &&
              h.section
                .class("stack")
                .attr("aria-live", "polite")
                .children(
                  h.h2(domain.found),
                  Filter(
                    h,
                    FilterChoice({
                      label: domain.extension,
                      name: "extension",
                      value: ending,
                      options: Array.map(endings, (extension) => ({
                        value: extension,
                        label: words.format.host(extension),
                      })),
                    }),
                    FilterChoice({
                      label: domain.length,
                      name: "longest",
                      value: longest === undefined ? undefined : `${longest}`,
                      options: Array.map(lengths, (length) => ({
                        value: `${length}`,
                        label: domain.upTo(words.format.count(length)),
                      })),
                    }),
                  ),
                  Loaded(h, words, h.queries.found, ({ currency, domains }) => {
                    // The wanted name comes first. Ideas take longer, and nobody waits for them.
                    const all = [...domains, ...ideas];
                    return h.div
                      .class("stack")
                      .children(
                        (Array.isReadonlyArrayNonEmpty(all) || AsyncResult.isSuccess(h.queries.ideas)) &&
                          Finds(h, words, store, { currency, domains: all }, action),
                        !AsyncResult.isSuccess(h.queries.ideas) && Loaded(h, words, h.queries.ideas, () => h.div()),
                        Array.some(all, ({ state }) => state === "unknown") &&
                          h.p.class("faint small").children(domain.unknownHint),
                        Array.some(all, ({ premium }) => premium !== null) &&
                          h.p.class("faint small").children(domain.premiumHint),
                      );
                  }),
                ),
            h.section.class("stack").children(
              h.h2(domain.prices),
              Loaded(h, words, h.queries.extensions, ({ categories, currency, extensions }) =>
                h.div.class("stack").children(
                  categories.length > 0 &&
                    h.nav
                      .class("tabs")
                      .attr("aria-label", domain.category)
                      .children(
                        ...Array.map(
                          [
                            { id: undefined, text: common.any },
                            ...Array.map(categories, (one) => ({ id: one.id, text: one.name.text })),
                          ],
                          ({ id, text }) =>
                            h.a
                              .key(text)
                              .attrs({
                                href: CustomerRoute.DomainSearch.href({
                                  search: {
                                    name,
                                    ...Struct.pick(narrowing, ["longest"]),
                                    ...(id === undefined ? {} : { category: id }),
                                  },
                                }),
                                "aria-current": id === category ? "page" : undefined,
                              })
                              .children(text),
                        ),
                      ),
                  PriceList(h, words, store, {
                    currency,
                    extensions: Array.filter(extensions, isListed),
                  }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([FindDomains.layer, SuggestDomains.layer, ListExtensions.layer, Trial.layer]));
