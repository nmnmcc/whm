/** The order itself: what is in it, for whom its domains are, how it is paid, and the button that places it. */
import { Array, Match, Option, pipe, Result, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { QuestionFields } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { RegistrantFields, registrantOf } from "#components/Registrant";
import { Empty } from "#components/Show";
import { Words } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import { Amount } from "#domain/Amount";
import { Cart, CartProduct } from "#domain/Cart";
import { answersOf, questionOf, Questions } from "#domain/CustomFields";
import { Placed, Placement } from "#domain/Orders";
import type { WayToPay } from "#domain/Payments";
import { expects } from "#domain/Problem";
import type { Registrant } from "#domain/Registrant";
import type { CartQuote } from "#domain/Store";
import { moduleName, ownWayName } from "#localization/Cells";

import { Basket, Change, changing, countOf } from "../../Basket.ts";
import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CheckOut } from "../billing/CheckOut.ts";
import { lookOf, QuoteCart } from "./Queries.ts";
import { cartOf, Summary } from "./Quoted.ts";

class GetBuyer extends UiHttpApi.QueryService<GetBuyer>()("customer/GetBuyer", {
  ...queries,
  group: "account",
  endpoint: "get",
}) {}
class ListGateways extends UiHttpApi.QueryService<ListGateways>()("customer/ListGateways", {
  ...queries,
  group: "gateways",
  endpoint: "list",
}) {}
class PlaceOrder extends UiHttpApi.CommandService<PlaceOrder>()("customer/PlaceOrder", {
  ...commands,
  group: "orders",
  endpoint: "place",
}) {}

const isTrue = (value: boolean): boolean => value;

const OrderForm = Form.about(
  "OrderForm",
  Schema.Struct({
    cart: Cart,
    referrer: Placement.fields.referrer,
    /** What the customer sees that it costs. */
    total: Amount,
  }),
  {
    input: Schema.Struct({
      ...Struct.pick(Placement.fields, ["registrant", "gateway", "notes"]),
      /** What is asked of each product of the cart, in its order. */
      products: Schema.Array(
        Schema.Struct({ questions: Questions, ...Struct.pick(CartProduct.fields, ["rootPassword"]) }),
      ),
      /** What the registry of each domain of the cart asks, in the same way. */
      domains: Schema.Array(Schema.Struct({ questions: Questions })),
      isAgreed: Schema.Boolean.check(Schema.makeFilter(isTrue, expects("terms_accepted"))),
    }),
    command: PlaceOrder,
    args: ({ domains, products, ...order }, { cart, ...subject }) => ({
      payload: {
        ...Struct.omit(order, ["isAgreed"]),
        ...subject,
        cart: {
          ...cart,
          products: Array.map(Array.zip(cart.products, products), ([product, { questions, ...said }]) => ({
            ...product,
            ...said,
            answers: answersOf(questions),
          })),
          domains: Array.map(Array.zip(cart.domains, domains), ([domain, { questions }]) => ({
            ...domain,
            answers: answersOf(questions),
          })),
        },
      },
    }),
  },
);

const Message = UiSchema.TaggedEnum({
  Ordered: { placed: Placed, gateway: Placement.fields.gateway },
  /** The way to a processor, unless there is none. */
  Led: { placed: Placed, to: Schema.NullOr(Schema.String) },
});

const { Invoice, Order } = Router.navigable(CustomerRoute);

export const Checkout = Html.component({
  name: "Checkout",
  props: Schema.Struct({ route: CustomerRoute.subset(["Checkout"]) }),
  /** The cart is empty once it was ordered, and the page is still there for a moment. */
  model: Schema.Struct({ isOrdered: Schema.Boolean }),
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
    gateways: { query: ListGateways, args: () => ({}) },
    /** Domains are registered for someone, who is most likely the customer. */
    buyer: {
      query: GetBuyer,
      args: ({ reads: { basket, visit } }) =>
        visit.session !== null &&
        mayAccess(visit.session, "profile") &&
        Array.isReadonlyArrayNonEmpty(basket.contents.domains)
          ? {}
          : undefined,
    },
  },
})
  .make({
    init: () => ({ isOrdered: false }),
    update: {
      Ordered: ($, { gateway, placed }) => {
        const { session, site } = $.reads.visit;
        const { id, status } = placed.invoice;
        const next = $.set({ isOrdered: true }).send(Basket, changing(Change.Ordered()));
        if (site.afterOrder === "order" || session === null || !mayAccess(session, "billing")) {
          return next.run(Order.replace({ params: { id: placed.id } }).pipe(Command.asNoop));
        }
        return site.afterOrder === "payment" && gateway !== null && status === "unpaid"
          ? next.run(
              CheckOut.make({ params: { id }, payload: { gateway } }).pipe(
                Command.match({
                  onSuccess: (checkout) =>
                    Message.Led({ placed, to: checkout._tag === "Redirect" ? checkout.url.href : null }),
                  onFailure: () => Message.Led({ placed, to: null }),
                }),
              ),
            )
          : next.run(Invoice.replace({ params: { id } }).pipe(Command.asNoop));
      },
      // Whoever comes back from the processor without having paid finds the invoice where the order was placed.
      Led: ($, { placed, to }) => {
        const shown = $.run(Invoice.replace({ params: { id: placed.invoice.id } }).pipe(Command.asNoop));
        return to === null ? shown : shown.run(Leave.make({ to }).pipe(Command.asNoop));
      },
    },
    view: (h, { isOrdered }) => {
      const { basket, texts, visit, words } = h.reads;
      const { store, titles } = texts;
      const { checkout: own } = store;
      const { common, registry } = words.messages;
      const { format } = words;
      const { reading, session, site } = visit;
      const { contents, isRead } = basket;

      const toCart = h.p(h.a.attr("href", CustomerRoute.Cart.href()).children(own.toCart));
      const waiting = h.p.class("loading").attr("role", "status").children(common.loading);

      const entrance = () => {
        const search = { next: CustomerRoute.Checkout.href() };
        return h.div
          .class("stack")
          .children(
            h.p(site.registration === "closed" ? own.strangersOnly : own.strangers),
            h.div
              .class("row")
              .children(
                site.registration !== "closed" &&
                  h.a
                    .class("button button-primary")
                    .attr("href", CustomerRoute.Register.href({ search }))
                    .children(titles.Register),
                h.a.class("button").attr("href", CustomerRoute.SignIn.href({ search })).children(titles.SignIn),
              ),
          );
      };

      const form = (
        cart: Cart,
        quote: CartQuote,
        gateways: ReadonlyArray<WayToPay>,
        forWhom: typeof Registrant.Encoded | null,
      ) => {
        // What costs nothing today can still cost something later, such as after a trial.
        const isPaidFor =
          quote.total > 0 || Array.some([...quote.products, ...quote.domains], ({ renewal }) => (renewal ?? 0) > 0);
        return OrderForm(h, {
          props: {
            success: null,
            subject: { cart, total: quote.total, referrer: contents.referral?.code ?? null },
            initial: {
              registrant: forWhom,
              gateway: isPaidFor
                ? pipe(
                    Array.findFirst(gateways, ({ gateway }) => gateway === visit.session?.gateway),
                    Option.orElse(() => Array.head(gateways)),
                    Option.map(Struct.get("gateway")),
                    Option.getOrNull,
                  )
                : null,
              notes: "",
              products: Array.map(quote.products, ({ fields }) => ({
                questions: Array.map(fields, (field) => questionOf(field)),
              })),
              domains: Array.map(quote.domains, ({ fields }) => ({
                questions: Array.map(fields, (field) => questionOf(field)),
              })),
              isAgreed: site.termsUrl === null,
            },
          },
          onEmit: { Sent: ({ result, values }) => Message.Ordered({ placed: result, gateway: values.gateway }) },
          view: (parts) => {
            const fields = Fields.of(h, words, parts);
            const cell = fields.cell("registrant");
            const asked = Array.zip(Form.entriesOf(fields.cell("products")), Array.zip(quote.products, contents.items));
            const registries = Array.zip(Form.entriesOf(fields.cell("domains")), quote.domains);
            return fields.form(
              ...Array.flatMap(asked, ([product, [{ fields: those, hasRoot }, { name }]]) =>
                Array.isReadonlyArrayEmpty(those) && !hasRoot
                  ? []
                  : [
                      h.fieldset
                        .key(product.path)
                        .class("stack")
                        .children(
                          h.legend(h.h2.attrs({ lang: foreign(words, name) }).children(name.text)),
                          hasRoot &&
                            fields.secret(Form.at(product, "rootPassword"), {
                              label: own.rootPassword,
                              hint: own.rootPasswordHint,
                              isStored: false,
                            }),
                          ...QuestionFields(h, words, fields, Form.at(product, "questions"), those),
                        ),
                    ],
              ),
              // Nobody knows better than the customer, who may well order for someone else.
              cell.value !== null &&
                h.fieldset
                  .class("stack")
                  .children(
                    h.legend(h.h2(own.registrant.title)),
                    h.p.class("faint").children(own.registrant.hint),
                    RegistrantFields(h, words, fields, { ...cell, value: cell.value }),
                  ),
              ...Array.flatMap(registries, ([domain, { fields: those, name }]) =>
                Array.isReadonlyArrayEmpty(those)
                  ? []
                  : [
                      h.fieldset
                        .key(domain.path)
                        .class("stack")
                        .children(
                          h.legend(h.h2(registry.asked.forDomain(format.host(name)))),
                          h.p.class("faint").children(registry.asked.hint),
                          ...QuestionFields(h, words, fields, Form.at(domain, "questions"), those),
                        ),
                    ],
              ),
              isPaidFor &&
                gateways.length > 1 &&
                fields.optionalSelect(fields.cell("gateway"), {
                  label: own.gateway,
                  none: own.gatewayLater,
                  options: Array.map(gateways, (way) => ({
                    value: way.gateway,
                    label: ownWayName(way, words) ?? moduleName(way.gateway, words.naming),
                  })),
                }),
              fields.area(fields.cell("notes"), { label: own.notes }),
              h.h2(store.cart.sum),
              Summary(h, words, quote),
              quote.awaitsTaxId &&
                h.p
                  .class("notice")
                  .children(
                    own.awaitsTaxId,
                    " ",
                    h.a
                      .attr("href", CustomerRoute.Account.href({ search: { edit: "profile" } }))
                      .children(own.toProfile),
                  ),
              site.termsUrl !== null &&
                h.div
                  .class("stack")
                  .children(
                    fields.checkbox(fields.cell("isAgreed"), { label: own.agree }),
                    h.p(h.a.attrs({ href: site.termsUrl, target: "_blank" }).children(texts.frame.terms)),
                  ),
              fields.submit(quote.total > 0 ? own.order : own.orderFree),
            );
          },
        });
      };

      const order = (reader: CustomerSession) => {
        return Result.match(cartOf(contents), {
          onFailure: (problem) =>
            h.p.class("notice notice-bad").children(Match.valueTags(problem, common.problem(format))),
          onSuccess: (cart) =>
            Loaded(h, words, h.queries.quote, (quote) =>
              Loaded(h, words, h.queries.gateways, (gateways) =>
                Array.isReadonlyArrayEmpty(cart.domains)
                  ? form(cart, quote, gateways, null)
                  : mayAccess(reader, "profile")
                    ? Loaded(h, words, h.queries.buyer, (buyer) =>
                        form(cart, quote, gateways, registrantOf(buyer, reading.region)),
                      )
                    : form(cart, quote, gateways, registrantOf(reader, reading.region)),
              ),
            ),
        });
      };

      const content = () => {
        if (isOrdered || !isRead) return waiting;
        if (countOf(contents) === 0) {
          const add = { label: store.cart.toStore, icon: "storefront", href: CustomerRoute.Store.href() };
          return Empty(h, { text: store.cart.empty, add });
        }
        if (session === null) return entrance();
        return mayAccess(session, "orders") ? order(session) : h.p.class("notice").children(own.notAllowed);
      };

      return Page(h, {
        props: { title: titles.Checkout, isPrivate: true },
        view: (page) => h.section.class("narrow stack stack-l").children(page.title(h.h1), toCart, content()),
      });
    },
  })
  .pipe(Component.provide([QuoteCart.layer, GetBuyer.layer, ListGateways.layer, PlaceOrder.layer, CheckOut.layer]));
