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
import { RegistrantFields, registrantOf } from "#components/Registrant";
import { Words } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import { Amount } from "#domain/Amount";
import { Cart } from "#domain/Cart";
import { answersOf, Questions } from "#domain/CustomFields";
import { Placed, Placement } from "#domain/Orders";
import type { WayToPay } from "#domain/Payments";
import { expects } from "#domain/Problem";
import type { Registrant } from "#domain/Registrant";
import { questionsWith } from "#domain/RegistryFields";
import type { CartQuote } from "#domain/Store";
import { HostName } from "#domain/Text";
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
      isAgreed: Schema.Boolean.check(Schema.makeFilter(isTrue, expects("terms_accepted"))),
      /** What the registry of each domain asks. */
      domains: Schema.Array(Schema.Struct({ name: HostName, questions: Questions })),
    }),
    command: PlaceOrder,
    args: ({ domains, ...order }, { cart, ...subject }) => ({
      payload: {
        ...Struct.omit(order, ["isAgreed"]),
        ...subject,
        cart: {
          ...cart,
          domains: Array.map(cart.domains, (domain) => ({
            ...domain,
            answers: pipe(
              Array.findFirst(domains, ({ name }) => name === domain.name),
              Option.match({ onNone: () => domain.answers, onSome: ({ questions }) => answersOf(questions) }),
            ),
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
              isAgreed: site.termsUrl === null,
              domains: Array.map(quote.domains, ({ asked, name }) => ({ name, questions: questionsWith(asked, {}) })),
            },
          },
          onEmit: { Sent: ({ result, values }) => Message.Ordered({ placed: result, gateway: values.gateway }) },
          view: (parts) => {
            const fields = Fields.of(h, words, parts);
            const cell = fields.cell("registrant");
            const asking = Array.flatMap(Form.entriesOf(fields.cell("domains")), (domain) => {
              const { name } = domain.value;
              const asked = pipe(
                Array.findFirst(quote.domains, (quoted) => quoted.name === name),
                Option.match({ onNone: () => [], onSome: (quoted) => quoted.asked }),
              );
              return Array.isReadonlyArrayEmpty(asked)
                ? []
                : [
                    h.fieldset
                      .key(name)
                      .class("stack")
                      .children(
                        h.legend(h.h2(registry.asked.forDomain(name))),
                        h.p.class("faint").children(registry.asked.hint),
                        ...QuestionFields(h, words, fields, Form.at(domain, "questions"), asked),
                      ),
                  ];
            });
            return fields.form(
              // Nobody knows better than the customer, who may well order for someone else.
              cell.value !== null &&
                h.fieldset
                  .class("stack")
                  .children(
                    h.legend(h.h2(own.registrant.title)),
                    h.p.class("faint").children(own.registrant.hint),
                    RegistrantFields(h, words, fields, { ...cell, value: cell.value }),
                  ),
              ...asking,
              isPaidFor &&
                gateways.length > 1 &&
                fields.optionalSelect(fields.cell("gateway"), {
                  label: own.gateway,
                  none: own.gatewayLater,
                  options: Array.map(gateways, (way) => ({
                    value: way.gateway,
                    label: ownWayName(way, words) ?? moduleName(way.gateway, words.messages),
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
                    h.a.attr("href", CustomerRoute.Account.href()).children(own.toProfile),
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
        const country = reading.region ?? site.companyCountry;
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
                        form(cart, quote, gateways, registrantOf(buyer, country)),
                      )
                    : form(cart, quote, gateways, registrantOf(reader, country)),
              ),
            ),
        });
      };

      const content = () => {
        if (isOrdered || !isRead) return waiting;
        if (countOf(contents) === 0) return h.p.class("empty").children(store.cart.empty);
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
