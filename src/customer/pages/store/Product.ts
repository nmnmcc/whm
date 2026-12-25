/** A product, with the form that puts it into the cart. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Path } from "#components/Place";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Figures, Head } from "#components/Record";
import { type Wording, Words } from "#components/Words";
import type { StoreProduct } from "#domain/Store";

import * as About from "../../About.ts";
import { Basket, Change, changing } from "../../Basket.ts";
import { OpenCart } from "../../CartSheet.ts";
import * as Navigation from "../../Navigation.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Configuration, Subject, usual, wantedOf } from "./Configuration.ts";
import { ConfigurationFields } from "./ConfigurationFields.ts";
import { OrderStages } from "./OrderPart.ts";
import { FollowDomains, ListExtensions, LookUpDomain, QuoteCart, lookOf, ShowProduct } from "./Queries.ts";
import type { StoreTexts } from "./Shelf.ts";
import { Trial, Wanted } from "./Trial.ts";

const ConfigurationForm = Form.about("ConfigurationForm", Subject, {
  input: Configuration,
  command: Trial,
  args: (configuration, subject) => ({ wanted: wantedOf(configuration, subject), look: subject.look }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({
  Configured: { wanted: Wanted, leadsTo: Configuration.fields.leadsTo },
  /** Whoever orders says that nobody has recommended it. */
  Unreferred: {},
});

const { Checkout } = Router.navigable(CustomerRoute);

/** What there is to know of a product before one configures it. */
const Told = <M>(h: Html.H<M>, words: Wording, texts: StoreTexts, product: StoreProduct) => {
  const { description, periods, termDays, traits } = product;
  const { format } = words;
  return h.div
    .class("stack")
    .children(
      description.text !== "" &&
        h.div.class("narrow").attr("lang", foreign(words, description)).children(Prose(h, description.text)),
      Figures(h, [
        ...Array.map(
          traits,
          ({ name, value }) =>
            [
              name.text,
              value === null ? texts.included : h.span.attr("lang", foreign(words, value)).children(value.text),
            ] as const,
        ),
        [texts.year.count, periods === null ? null : format.number(periods)],
        [texts.lasts, termDays === null ? null : format.days(termDays)],
      ]),
    );
};

export const Product = Html.component({
  name: "Product",
  props: Schema.Struct({ route: CustomerRoute.subset(["Product"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    product: {
      query: ShowProduct,
      args: ({ props, reads }) => ({
        params: { slug: props.route.params.product },
        query: lookOf(reads.visit.reading),
      }),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Configured: ($, { leadsTo, wanted }) =>
        $.send(Basket, changing(Change.Added(wanted))).run(
          (leadsTo === "cart" ? OpenCart.make() : Checkout.push()).pipe(Command.asNoop),
        ),
      Unreferred: ($) => $.send(Basket, changing(Change.Referred({ referral: null }))),
    },
    view: (h) => {
      const { basket, texts, visit, words } = h.reads;
      const { route } = h.props;
      const { store } = texts;
      const { contents } = basket;
      const look = lookOf(visit.reading);
      return LoadedPage(h, words, h.queries.product, (product) => {
        const { description, group, id, isSoldOut, name, searchTexts, slug } = product;
        const told = searchTexts.description ?? beginningOf(description.text);
        const section = CustomerRoute.ProductGroup.href({ params: { group: group.slug } });
        return Page(h, {
          props: {
            title: name.text,
            headTitle: searchTexts.title ?? name.text,
            ...(told === "" ? {} : { description: told }),
            about: About.product(visit.site, product),
          },
          view: (page) =>
            h.section.class("stack stack-l").children(
              h.div.class("stack").children(
                Path(h, words, [
                  { label: Navigation.nameOf(texts, visit.session, "Store"), href: CustomerRoute.Store.href() },
                  { label: group.name.text, href: section, lang: foreign(words, group.name) },
                ]),
                Head(h, {
                  title: page.title(h.h1.attr("lang", foreign(words, name))),
                }),
                !isSoldOut && OrderStages(h, store, "configure"),
              ),
              isSoldOut && h.p.class("notice").children(store.soldOut),
              Told(h, words, store, product),
              !isSoldOut &&
                ConfigurationForm(h, {
                  key: id,
                  props: {
                    success: null,
                    subject: { productId: id, shelf: { group: group.slug, product: slug }, name, look },
                    initial: usual(product, route.search),
                  },
                  onEmit: {
                    Sent: ({ result, values }) => Message.Configured({ wanted: result, leadsTo: values.leadsTo }),
                  },
                  view: (form) =>
                    ConfigurationFields(
                      h,
                      {
                        words,
                        texts: store,
                        look,
                        product,
                        domains: contents.domains,
                        referral:
                          contents.referral === null
                            ? null
                            : { code: contents.referral.code, removed: Message.Unreferred() },
                        year: {
                          isOpen: route.search.price === "year",
                          href: CustomerRoute.Product.href({
                            params: route.params,
                            search: { ...route.search, price: "year" },
                          }),
                        },
                      },
                      form,
                    ),
                }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      ShowProduct.layer,
      FollowDomains.layer,
      ListExtensions.layer,
      LookUpDomain.layer,
      QuoteCart.layer,
      Trial.layer,
      OpenCart.layer,
    ]),
  );
