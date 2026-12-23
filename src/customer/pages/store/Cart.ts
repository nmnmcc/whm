/** What someone has chosen so far, with what it costs and what keeps it from being ordered. */
import { Array, Match, Option, Result, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button, LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { Head } from "#components/Record";
import { Wrong } from "#components/Submission";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { type Cart as CartOrdered, KeptDomain } from "#domain/Cart";
import type { Currency } from "#domain/Money";
import type { CartQuote } from "#domain/Store";

import { Basket, Change, changing, countOf, type Item, type Renewal, type RenewedService } from "../../Basket.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { RenewalTerm } from "../domains/RenewalTerm.ts";
import { Currencies } from "./Currencies.ts";
import { DomainForm, TermChoice, TermFields } from "./Domains.ts";
import { Empty } from "./Empty.ts";
import { inquiryOf } from "./FirstOrder.ts";
import { Promotion } from "./Promotion.ts";
import { ListExtensions, lookOf, QuoteCart } from "./Queries.ts";
import { Additions, cartOf, Parts, quotedFor, refusalOf, Total } from "./Quoted.ts";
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
      args: ({ reads: { basket, visit } }) => inquiryOf(visit, basket.contents),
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
            onSome: ({ text }) => Wrong(h, text),
          },
        );
      const removing = (change: Change, name: string) =>
        Button(h, {
          label: common.takeOut,
          look: "text",
          onPress: Message.Changed({ change }),
        }).attr("aria-label", own.remove(name));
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
        const isPremium = Option.exists(priced, ({ premium }) => premium);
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
            // A premium name is only had year by year.
            !isPremium &&
              TermChoice(h, words, store, look, one, (years) =>
                Message.Changed({ change: Change.Added({ items: [], domains: [{ ...one, years }], renewals: [] }) }),
              ),
            Unfold(
              h,
              own.more,
              DomainForm(h, {
                key: one.name,
                props: { subject: look, initial: filled(one) },
                onEmit: {
                  // The time is chosen above, perhaps while the form was open.
                  Sent: ({ result }) =>
                    Message.Changed({
                      change: Change.Added({
                        ...result,
                        domains: Array.map(result.domains, (changed) => ({ ...changed, years: one.years })),
                      }),
                    }),
                },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    TermFields(h, words, store, fields, look, {
                      kind: one.kind,
                      isPremium,
                      name: one.name,
                      years: null,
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

      /** What keeps the cart from being ordered. What is wrong with the code is said where it is. */
      const hindrance = Option.map(
        Option.filter(refusal, ({ part }) => part !== "promotion"),
        ({ part, text }) => Wrong(h, part === undefined ? text : own.refused),
      );

      const sum = (cart: CartOrdered) =>
        [
          h.div.class("stack sum-lines").children(
            h.h2(own.sum),
            Option.match(quoted, {
              onNone: () =>
                Option.getOrElse(
                  hindrance,
                  () => Option.isNone(refusal) && h.p.class("loading").attr("role", "status").children(common.loading),
                ),
              onSome: (quote) => Additions(h, words, quote),
            }),
            Promotion(h, {
              props: {
                cart,
                look,
                refusal: Option.flatMap(refusal, ({ part, text }) =>
                  part === "promotion" ? Option.some(text) : Option.none(),
                ),
              },
            }),
          ),
          Option.isSome(quoted) &&
            h.div
              .class("sum-bar")
              .children(
                Total(h, words, quoted.value, h.queries.quote),
                LinkButton(h, { label: own.checkOut, look: "main", href: CustomerRoute.Checkout.href() }),
              ),
        ] as const;

      const full = () =>
        h.div.class("form-beside").children(
          h.ul
            .class("stack")
            .children(
              ...Array.map(contents.items, item),
              ...Array.map(contents.domains, domain),
              ...Array.map(contents.renewals, renewal),
              ...Array.map(contents.renewedServices, renewedService),
            ),
          h.section
            .class("card sum")
            .attr("aria-label", own.sum)
            .children(
              ...Result.match(cartOf(contents), {
                onFailure: (problem) => [Wrong(h, Match.valueTags(problem, common.problem(format)))] as const,
                onSuccess: sum,
              }),
            ),
        );

      return Page(h, {
        props: { title: titles.Cart, isPrivate: true },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [Currencies(h, words, store, visit, CustomerRoute.print(h.props.route))],
            }),
            isRead
              ? countOf(contents) === 0
                ? Empty(h, store)
                : full()
              : h.p.class("loading").attr("role", "status").children(common.loading),
          ),
      });
    },
  })
  .pipe(Component.provide([QuoteCart.layer, ListExtensions.layer, Trial.layer]));
