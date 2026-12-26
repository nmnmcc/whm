/** A product, with the form that puts it into the cart. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Arriving, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Path } from "#components/Place";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Figures, Head } from "#components/Record";
import { Status } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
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
import { FreeOrder, isOrderedAtOnce } from "./FreeOrder.ts";
import { OrderStages } from "./OrderPart.ts";
import {
  FollowDomains,
  ListExtensions,
  LookUpDomain,
  lookOf,
  QuoteCart,
  ShowKept,
  ShowProduct,
  ShowWait,
} from "./Queries.ts";
import type { StoreTexts } from "./Shelf.ts";
import { SoldOut } from "./SoldOut.ts";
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

/** What the operator has written about a product. */
const Described = <M>(h: Html.H<M>, words: Wording, { description }: StoreProduct) =>
  description.text === ""
    ? null
    : h.div.class("narrow").attr("lang", foreign(words, description)).children(Prose(h, description.text));

/** What there is to know of a product before one configures it. */
const Told = <M>(h: Html.H<M>, words: Wording, texts: StoreTexts, product: StoreProduct) => {
  const { periods, termDays, traits } = product;
  const { format } = words;
  return h.div
    .class("stack")
    .children(
      Described(h, words, product),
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
    kept: {
      query: ShowKept,
      args: ({ props }) => {
        const { kept: id } = props.route.search;
        return id === undefined ? undefined : { params: { id } };
      },
    },
    /** What is kept for the account needs no link to it. */
    own: {
      query: ShowWait,
      args: ({ queries: { product }, reads: { visit } }) =>
        Option.getOrUndefined(
          Option.flatMap(AsyncResult.value(product), ({ id }) =>
            visit.session !== null && mayAccess(visit.session, "orders")
              ? Option.some({ params: { id } })
              : Option.none(),
          ),
        ),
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
      const { format } = words;
      const look = lookOf(visit.reading);
      return LoadedPage(h, words, h.queries.product, (product) => {
        const { description, group, id, isSoldOut, name, searchTexts, slug } = product;
        const told = searchTexts.description ?? beginningOf(description.text);
        const section = CustomerRoute.ProductGroup.href({ params: { group: group.slug } });
        const { wait } = store;
        const { search } = route;
        const own = Option.getOrNull(AsyncResult.value(h.queries.own));
        const linked = Option.getOrNull(AsyncResult.value(h.queries.kept));
        const kept = own?._tag === "Kept" ? own : linked?.productId === id ? linked : null;
        // Until it is known what is kept, there is nothing to configure.
        const isAwaited = search.kept !== undefined && AsyncResult.isInitial(h.queries.kept);
        const isOver = search.kept !== undefined && kept === null && !isAwaited;
        const canOrder = (!isSoldOut || kept !== null) && !isAwaited;
        const waitId = kept?.id ?? null;
        const isAtOnce = isOrderedAtOnce(visit, product);
        const initial = usual(product, search, kept ?? undefined);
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
                  state: canOrder || isAwaited ? null : Status(h, "warn", store.soldOut),
                }),
                canOrder && !isAtOnce && OrderStages(h, store, "configure"),
              ),
              kept !== null &&
                h.p
                  .class("notice notice-good")
                  .attr("role", "status")
                  .children(wait.kept(format.instant(kept.until))),
              isOver && h.p.class("notice").attr("role", "status").children(wait.over),
              canOrder ? Told(h, words, store, product) : Described(h, words, product),
              isAwaited ? Arriving(h, words) : !canOrder && SoldOut(h, words, store, product),
              canOrder &&
                isAtOnce &&
                FreeOrder(h, {
                  key: waitId ?? id,
                  props: {
                    product,
                    waitId,
                    configuration: initial,
                    here: CustomerRoute.Product.href({ params: route.params, search }),
                  },
                }),
              canOrder &&
                !isAtOnce &&
                ConfigurationForm(h, {
                  key: waitId ?? id,
                  props: {
                    success: null,
                    subject: { productId: id, waitId, shelf: { group: group.slug, product: slug }, name, look },
                    initial,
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
                        waitId,
                        domains: contents.domains,
                        referral:
                          contents.referral === null
                            ? null
                            : { code: contents.referral.code, removed: Message.Unreferred() },
                        year: {
                          isOpen: search.price === "year",
                          href: CustomerRoute.Product.href({
                            params: route.params,
                            search: { ...search, price: "year" },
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
      ShowKept.layer,
      ShowWait.layer,
      FollowDomains.layer,
      ListExtensions.layer,
      LookUpDomain.layer,
      QuoteCart.layer,
      Trial.layer,
      OpenCart.layer,
    ]),
  );
