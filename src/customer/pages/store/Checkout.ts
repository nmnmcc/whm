/** The order itself: what is in it, for whom its domains are, how it is paid, and the button that places it. */
import { Array, Match, Option, pipe, Result, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AddressFields } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { blankAddress } from "#components/Profile";
import { type Wording, Words } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import { Amount } from "#domain/Amount";
import { Cart } from "#domain/Cart";
import type { GatewayName } from "#domain/Modules";
import { Placed, Placement } from "#domain/Orders";
import { expects } from "#domain/Problem";
import { namesOf, type Registrant } from "#domain/Registrant";
import type { CartQuote } from "#domain/Store";
import type { CountryCode } from "#domain/Text";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { moduleName } from "#localization/Cells";

import { Basket, Change, changing, countOf } from "../../Basket.ts";
import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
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
    }),
    command: PlaceOrder,
    args: (order, subject) => ({ payload: { ...Struct.omit(order, ["isAgreed"]), ...subject } }),
  },
);

const Message = UiSchema.TaggedEnum({ Ordered: { placed: Placed } });

const { Invoice, Order } = Router.navigable(CustomerRoute);

type Written = typeof Registrant.Encoded;

/** The customer, as far as they are known, is who most of them register a domain for. */
const registrantOf = (name: string, email: string, country: CountryCode | null): Written => ({
  ...namesOf(name, country ?? ""),
  organization: "",
  email,
  phone: "",
  address: blankAddress(country),
});

/** For whom the domains are. Nobody knows better than the customer, who may well order for someone else. */
const RegistrantFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { account: { profile }, store: { checkout } }: CustomerTexts,
  fields: Fields.Fields<M, Whole>,
  registrant: Form.Cell<Written, Whole>,
) => {
  const { registrant: own } = checkout;
  return h.fieldset.class("stack").children(
    h.legend(h.h2(own.title)),
    h.p.class("faint").children(own.hint),
    fields.text(Form.at(registrant, "givenName"), {
      label: own.givenName,
      hint: own.givenNameHint,
      autocomplete: "given-name",
    }),
    fields.text(Form.at(registrant, "familyName"), {
      label: own.familyName,
      autocomplete: "family-name",
      isExpected: true,
    }),
    fields.text(Form.at(registrant, "organization"), { label: profile.company, autocomplete: "organization" }),
    fields.text(Form.at(registrant, "email"), { label: own.email, type: "email", autocomplete: "email" }),
    fields.text(Form.at(registrant, "phone"), {
      label: profile.phone,
      hint: profile.phoneHint,
      type: "tel",
      autocomplete: "tel",
    }),
    AddressFields(h, words, fields, Form.at(registrant, "address")),
  );
};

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
      Ordered: ($, { placed }) => {
        const { session } = $.reads.visit;
        const next =
          session !== null && mayAccess(session, "billing")
            ? Invoice.replace({ params: { id: placed.invoice.id } })
            : Order.replace({ params: { id: placed.id } });
        return $.set({ isOrdered: true }).send(Basket, changing(Change.Ordered())).run(next.pipe(Command.asNoop));
      },
    },
    view: (h, { isOrdered }) => {
      const { basket, texts, visit, words } = h.reads;
      const { store, titles } = texts;
      const { checkout: own } = store;
      const { common } = words.messages;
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
        gateways: ReadonlyArray<GatewayName>,
        forWhom: typeof Registrant.Encoded | null,
      ) =>
        OrderForm(h, {
          props: {
            success: null,
            subject: { cart, total: quote.total, referrer: contents.referral?.code ?? null },
            initial: {
              registrant: forWhom,
              gateway: pipe(
                Array.findFirst(gateways, (gateway) => gateway === visit.session?.gateway),
                Option.orElse(() => Array.head(gateways)),
                Option.getOrNull,
              ),
              notes: "",
              isAgreed: site.termsUrl === null,
            },
          },
          onEmit: { Sent: ({ result }) => Message.Ordered({ placed: result }) },
          view: (parts) => {
            const fields = Fields.of(h, words, parts);
            const cell = fields.cell("registrant");
            return fields.form(
              cell.value !== null && RegistrantFields(h, words, texts, fields, { ...cell, value: cell.value }),
              gateways.length > 1 &&
                fields.optionalSelect(fields.cell("gateway"), {
                  label: own.gateway,
                  none: own.gatewayLater,
                  options: Array.map(gateways, (value) => ({ value, label: moduleName(value, words.messages) })),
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
                    ? Loaded(h, words, h.queries.buyer, ({ address, company, email, name, phone }) =>
                        form(cart, quote, gateways, {
                          ...registrantOf(name, email, address?.country ?? country),
                          organization: company,
                          phone: phone ?? "",
                          ...(address === null ? {} : { address }),
                        }),
                      )
                    : form(cart, quote, gateways, registrantOf(reader.name, reader.email, country)),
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
  .pipe(Component.provide([QuoteCart.layer, GetBuyer.layer, ListGateways.layer, PlaceOrder.layer]));
