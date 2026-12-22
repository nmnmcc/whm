/** What someone has chosen so far, with what it costs and what keeps it from being ordered. */
import { Array, Match, Option, Result, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { KeptDomain } from "#domain/Cart";
import type { Currency } from "#domain/Money";
import type { CartQuote } from "#domain/Store";

import { Basket, Change, changing, countOf, type Item, type Renewal, type RenewedService } from "../../Basket.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { RenewalTerm } from "../domains/RenewalTerm.ts";
import { Currencies } from "./Currencies.ts";
import { DomainForm, TermFields } from "./Domains.ts";
import { Promotion } from "./Promotion.ts";
import { ListExtensions, lookOf, QuoteCart } from "./Queries.ts";
import { cartOf, Parts, quotedFor, refusalOf, Sums } from "./Quoted.ts";
import { Trial } from "./Trial.ts";

const Message = UiSchema.TaggedEnum({ Changed: { change: Change } });

const filled = Form.filled(KeptDomain);

export const Cart = Html.component({
  name: "Cart",
  props: Schema.Struct({ route: CustomerRoute.subset(["Cart"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    quote: {
      query: QuoteCart,
      args: ({ reads: { basket, visit } }) =>
        Result.match(cartOf(basket.contents), {
          onFailure: () => undefined,
          onSuccess: (payload) => ({ query: lookOf(visit.reading), payload }),
        }),
    },
  },
})
  .make({
    init: () => null,
    update: { Changed: ($, { change }) => $.send(Basket, changing(change)) },
    view: (h) => {
      const { basket, texts, visit, words } = h.reads;
      const { store, titles } = texts;
      const { cart: own } = store;
      const { common } = words.messages;
      const { format } = words;
      const { contents, isRead } = basket;
      const look = lookOf(visit.reading);
      const quoted = quotedFor(h.queries.quote, contents);
      const refusal = refusalOf(words, h.queries.quote);

      const refusalAt = (part: string) =>
        Option.match(
          Option.filter(refusal, (one) => one.part === part),
          {
            onNone: () => null,
            onSome: ({ text }) => h.p.class("notice notice-bad").attr("role", "alert").children(text),
          },
        );
      const removing = (change: Change, name: string) =>
        h.button
          .class("button button-plain")
          .attrs({ type: "button", "aria-label": own.remove(name) })
          .on("click", Message.Changed({ change }))
          .children(common.remove);
      const Priced = (currency: Currency, priced: Pick<CartQuote["products"][number], "lines">, later: string | null) =>
        h.div
          .class("stack")
          .children(
            Parts(h, words, currency, priced),
            later !== null && h.p.class("faint small").children(store.later(later)),
          );

      const item = (one: Item, index: number) => {
        const { name, product, shelf } = one;
        const host = product.domain === null ? null : format.host(product.domain);
        return h.li
          .key(`item ${index}`)
          .class("card stack")
          .children(
            h.div.class("row-apart").children(
              h.h2(
                h.a
                  .attrs({
                    href:
                      shelf !== null
                        ? CustomerRoute.Product.href({ params: shelf })
                        : product.parentId !== null
                          ? CustomerRoute.Service.href({ params: { id: product.parentId } })
                          : CustomerRoute.Store.href(),
                    lang: foreign(words, name),
                  })
                  .children(name.text),
              ),
              removing(Change.ItemRemoved({ item: one }), name.text),
            ),
            refusalAt(`products.${index}`),
            Option.match(
              Option.flatMap(quoted, ({ currency, products }) =>
                Option.map(Array.get(products, index), (priced) => ({ currency, ...priced })),
              ),
              {
                onNone: () => host !== null && h.p(host),
                onSome: ({ currency, cycle, lines, renewal }) =>
                  Priced(
                    currency,
                    { lines },
                    renewal === null ? null : store.price[cycle](format.money({ amount: renewal, currency })),
                  ),
              },
            ),
          );
      };

      const domain = (one: KeptDomain, index: number) => {
        const host = format.host(one.name);
        const priced = Option.flatMap(quoted, ({ currency, domains }) =>
          Option.map(Array.get(domains, index), (found) => ({ currency, ...found })),
        );
        return h.li
          .key(`domain ${one.name}`)
          .class("card stack")
          .children(
            h.div.class("row-apart").children(h.h2(host), removing(Change.DomainRemoved({ name: one.name }), host)),
            refusalAt(`domains.${index}`),
            Option.match(priced, {
              onNone: () => h.p(words.messages.vocabulary.domainKind[one.kind]),
              onSome: ({ currency, lines, renewal }) =>
                Priced(
                  currency,
                  { lines },
                  store.domain.term(format.money({ amount: renewal, currency }), format.count(one.years)),
                ),
            }),
            Unfold(
              h,
              own.change,
              DomainForm(h, {
                key: one.name,
                props: { subject: look, initial: filled(one) },
                onEmit: {
                  Sent: ({ result }) => Message.Changed({ change: Change.Added(result) }),
                },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    TermFields(h, words, store, fields, look, {
                      kind: one.kind,
                      isPremium: Option.exists(priced, ({ premium }) => premium),
                      name: one.name,
                      years: fields.cell("years"),
                      authCode: fields.cell("authCode"),
                      extras: fields.cell("extras"),
                      language: fields.cell("language"),
                    }),
                    fields.lines(fields.cell("nameservers"), {
                      label: store.domain.nameservers,
                      hint: store.domain.nameserversHint,
                    }),
                    fields.save(),
                  );
                },
              }),
            ),
          );
      };

      const renewal = (one: Renewal, index: number) => {
        const { domainId, name } = one;
        const host = format.host(name);
        return h.li
          .key(`renewal ${domainId}`)
          .class("card stack")
          .children(
            h.div.class("row-apart").children(h.h2(host), removing(Change.RenewalRemoved({ domainId }), host)),
            refusalAt(`renewals.${index}`),
            Option.match(
              Option.flatMap(quoted, ({ currency, renewals }) =>
                Option.map(Array.get(renewals, index), ({ lines }) => ({ currency, lines })),
              ),
              {
                onNone: () => h.p(texts.domains.renewal.title),
                onSome: ({ currency, lines }) => Priced(currency, { lines }, null),
              },
            ),
            RenewalTerm(h, { props: { renewal: one } }),
          );
      };

      const renewedService = ({ id, name }: RenewedService, index: number) =>
        h.li
          .key(`renewed ${id}`)
          .class("card stack")
          .children(
            h.div
              .class("row-apart")
              .children(
                h.h2(h.a.attr("href", CustomerRoute.Service.href({ params: { id } })).children(name)),
                removing(Change.RenewedServiceRemoved({ id }), name),
              ),
            refusalAt(`renewedServices.${index}`),
            Option.match(
              Option.flatMap(quoted, ({ currency, renewedServices }) =>
                Option.map(Array.get(renewedServices, index), ({ lines }) => ({ currency, lines })),
              ),
              {
                onNone: () => h.p(own.renewal),
                onSome: ({ currency, lines }) => Priced(currency, { lines }, null),
              },
            ),
          );

      const empty = () =>
        h.div
          .class("empty stack")
          .children(h.p(own.empty), h.p(h.a.attr("href", CustomerRoute.Store.href()).children(own.toStore)));

      /** What it costs, or why nobody can say. */
      const sum = Option.match(quoted, {
        onNone: () =>
          Option.match(refusal, {
            onNone: () => h.p.class("loading").children(common.loading),
            onSome: ({ part, text }) =>
              // What is wrong with the code is said below, where it is.
              part === "promotion"
                ? null
                : h.p.class("notice notice-bad").children(part === undefined ? text : own.refused),
          }),
        onSome: (quote) => Sums(h, words, quote),
      });

      const full = () =>
        h.div.class("beside").children(
          h.ul
            .class("stack")
            .children(
              ...Array.map(contents.items, item),
              ...Array.map(contents.domains, domain),
              ...Array.map(contents.renewals, renewal),
              ...Array.map(contents.renewedServices, renewedService),
            ),
          h.section
            .class("card stack")
            .attr("aria-label", own.sum)
            .children(
              ...Result.match(cartOf(contents), {
                onFailure: (problem) => [
                  h.p.class("notice notice-bad").children(Match.valueTags(problem, common.problem(format))),
                ],
                onSuccess: (cart) => [
                  h.div.attr("aria-live", "polite").children(sum),
                  Promotion(h, {
                    props: {
                      cart,
                      look,
                      refusal: Option.flatMap(refusal, ({ part, text }) =>
                        part === "promotion" ? Option.some(text) : Option.none(),
                      ),
                    },
                  }),
                ],
              }),
              Option.isSome(quoted) &&
                h.a.class("button button-primary").attr("href", CustomerRoute.Checkout.href()).children(own.checkOut),
            ),
        );

      return Page(h, {
        props: { title: titles.Cart, isPrivate: true },
        view: (page) =>
          h.section
            .class("stack stack-l")
            .children(
              h.div
                .class("row-apart")
                .children(page.title(h.h1), Currencies(h, words, store, visit, CustomerRoute.print(h.props.route))),
              isRead
                ? countOf(contents) === 0
                  ? empty()
                  : full()
                : h.p.class("loading").attr("role", "status").children(common.loading),
            ),
      });
    },
  })
  .pipe(Component.provide([QuoteCart.layer, ListExtensions.layer, Trial.layer]));
