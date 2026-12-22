/** A product, with the form that puts it into the cart. */
import { Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Words } from "#components/Words";

import * as About from "../../About.ts";
import { Basket, Change, changing } from "../../Basket.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Configuration, Subject, usual, wantedOf } from "./Configuration.ts";
import { ConfigurationFields } from "./ConfigurationFields.ts";
import { Currencies } from "./Currencies.ts";
import { FindDomains, ListExtensions, lookOf, ShowProduct } from "./Queries.ts";
import { Limits } from "./Shelf.ts";
import { Trial, Wanted } from "./Trial.ts";

const ConfigurationForm = Form.about("ConfigurationForm", Subject, {
  input: Configuration,
  command: Trial,
  args: (configuration, subject) => ({ wanted: wantedOf(configuration, subject), look: subject.look }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({ Configured: { wanted: Wanted } });

const { Cart } = Router.navigable(CustomerRoute);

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
      Configured: ($, { wanted }) =>
        $.send(Basket, changing(Change.Added(wanted))).run(Cart.push().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { basket, texts, visit, words } = h.reads;
      const { store } = texts;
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
              h.div
                .class("stack")
                .children(
                  h.p(h.a.attrs({ href: section, lang: foreign(words, group.name) }).children(group.name.text)),
                  h.div
                    .class("row-apart")
                    .children(
                      page.title(h.h1.attr("lang", foreign(words, name))),
                      Currencies(h, words, store, visit, CustomerRoute.print(h.props.route)),
                    ),
                ),
              h.div.class("columns").children(
                h.div
                  .class("stack")
                  .children(
                    description.text !== "" &&
                      h.div.attr("lang", foreign(words, description)).children(Prose(h, description.text)),
                    ...Limits(h, words, store, product),
                  ),
                isSoldOut
                  ? h.p.class("notice").children(store.soldOutNow)
                  : ConfigurationForm(h, {
                      key: id,
                      props: {
                        success: null,
                        subject: { productId: id, shelf: { group: group.slug, product: slug }, name, look },
                        initial: usual(product),
                      },
                      onEmit: { Sent: ({ result }) => Message.Configured({ wanted: result }) },
                      view: (form) =>
                        ConfigurationFields(
                          h,
                          { words, texts: store, look, product, domains: basket.contents.domains },
                          form,
                        ),
                    }),
              ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([ShowProduct.layer, FindDomains.layer, ListExtensions.layer, Trial.layer]));
