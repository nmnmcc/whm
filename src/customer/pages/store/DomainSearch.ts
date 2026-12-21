/** Finds a domain that can still be had, and brings one here that someone has elsewhere. */
import { Array, Match, Option, pipe, Result, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { KeptDomain } from "#domain/Cart";
import type { ExtensionCategoryId } from "#domain/Ids";
import * as Problem from "#domain/Problem";
import { type FoundDomain, WantedDomain } from "#domain/Store";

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

/** The category that someone narrowed the extensions down to. */
const within = ({ category }: { readonly category?: ExtensionCategoryId | undefined }) =>
  category === undefined ? {} : { category };

const decode = Schema.decodeUnknownResult(WantedDomain, { reportInput: true });
const filled = Form.filled(KeptDomain);

export const DomainSearch = Html.component({
  name: "DomainSearch",
  props: Schema.Struct({ route: CustomerRoute.subset(["DomainSearch"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    found: {
      query: FindDomains,
      args: ({ props, reads }) =>
        pipe(
          Result.getSuccess(decode(props.route.search.name)),
          Option.map((wanted) => ({
            query: { ...lookOf(reads.visit.reading), wanted, ...within(props.route.search) },
          })),
          Option.getOrUndefined,
        ),
    },
    ideas: {
      query: SuggestDomains,
      args: ({ props, reads }) =>
        pipe(
          Result.getSuccess(decode(props.route.search.name)),
          Option.map((wanted) => ({ query: { ...lookOf(reads.visit.reading), wanted } })),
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
      const { category, name, transfer } = h.props.route.search;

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
            h.button
              .class("button")
              .attr("type", "button")
              .on("click", Message.Took({ domains: [usualDomain(host, "register")] }))
              .children(store.put),
          // A name that was not asked for is hardly one that someone has.
          (state === "taken" || (state === "unknown" && Result.getOrNull(wanted) === host)) &&
            comesOver &&
            h.a
              .attr(
                "href",
                CustomerRoute.DomainSearch.href({ search: { ...within({ category }), name, transfer: host } }),
              )
              .children(domain.bring),
          state === "taken" &&
            h.a.attr("href", CustomerRoute.Whois.href({ params: { name: host } })).children(domain.whois),
        );
      };

      return Page(h, {
        props: { title: texts.titles.DomainSearch, description: domain.about(visit.site.companyName) },
        view: (page) =>
          h.section.class("stack stack-l").children(
            h.div
              .class("row-apart")
              .children(page.title(h.h1), Currencies(h, words, store, visit, CustomerRoute.print(h.props.route))),
            SearchForm(h, words, store, { name, category, problem }),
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
                  Loaded(h, words, h.queries.found, (found) =>
                    h.div
                      .class("stack")
                      .children(
                        Finds(h, words, store, found, action),
                        Array.some(found.domains, ({ state }) => state === "unknown") &&
                          h.p.class("faint small").children(domain.unknownHint),
                        Array.some(found.domains, ({ premium }) => premium !== null) &&
                          h.p.class("faint small").children(domain.premiumHint),
                      ),
                  ),
                  Loaded(h, words, h.queries.ideas, (ideas) =>
                    h.div
                      .class("stack")
                      .children(
                        ...(ideas.domains.length === 0
                          ? []
                          : [h.h2(domain.ideas), Finds(h, words, store, ideas, action)]),
                      ),
                  ),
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
                                  search: { name, ...within({ category: id }) },
                                }),
                                "aria-current": id === category ? "page" : undefined,
                              })
                              .children(text),
                        ),
                      ),
                  PriceList(h, words, store, {
                    currency,
                    extensions: Array.filter(
                      extensions,
                      (extension) => category === undefined || Array.contains(extension.categories, category),
                    ),
                  }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([FindDomains.layer, SuggestDomains.layer, ListExtensions.layer, Trial.layer]));
