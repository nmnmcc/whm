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

import { Basket, Change, changing, countOf, type Item } from "../../Basket.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { DomainForm, ExtraFields, TermChoice, TermFields } from "./Domains.ts";
import { Empty } from "./Empty.ts";
import { inquiryOf } from "./FirstOrder.ts";
import { Later } from "./OrderSum.ts";
import { Promotion } from "./Promotion.ts";
import { ListExtensions, lookOf, QuoteCart } from "./Queries.ts";
import { Additions, cartOf, Parts, Reduced, quotedFor, refusalOf, Total } from "./Quoted.ts";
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
                onSome: ({ currency, lines }) => Parts(h, words, currency, { lines }),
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
              onSome: ({ currency, lines }) => Parts(h, words, currency, { lines }),
            }),
            // A premium name is only had year by year.
            !isPremium &&
              TermChoice(h, words, store, look, one, (years) =>
                Message.Changed({ change: Change.Added({ items: [], domains: [{ ...one, years }] }) }),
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
                      language: fields.cell("language"),
                    }),
                    ExtraFields(h, words, store, fields, look, {
                      name: one.name,
                      extras: fields.cell("extras"),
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

      /** What keeps the cart from being ordered. What is wrong with the code is said where it is. */
      const hindrance = Option.map(
        Option.filter(refusal, ({ part }) => part !== "promotion"),
        ({ part, text }) => Wrong(h, part === undefined ? text : own.refused),
      );

      const sum = (cart: CartOrdered) =>
        [
          h.div.class("stack sum-lines").children(
            h.h2(store.bill.title),
            Option.match(quoted, {
              onNone: () =>
                Option.getOrElse(
                  hindrance,
                  () => Option.isNone(refusal) && h.p.class("loading").attr("role", "status").children(common.loading),
                ),
              onSome: (quote) =>
                h.div
                  .class("stack")
                  .children(
                    quote.promotion !== null && h.ul.class("brief").children(Reduced(h, words, store, quote)),
                    Additions(h, words, quote),
                    Later(h, words, store, quote),
                  ),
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
          h.ul.class("stack").children(...Array.map(contents.items, item), ...Array.map(contents.domains, domain)),
          h.section
            .class("card sum")
            .attr("aria-label", store.bill.title)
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
