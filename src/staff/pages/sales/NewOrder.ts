/** An order that staff place for a customer, such as on the phone, with what it comes to while they write it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { explain } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { WayField } from "#components/PayMethods";
import { registrantOf } from "#components/Registrant";
import { RegistrantFields } from "#components/Registrant";
import { Facts } from "#components/Show";
import { Wrong } from "#components/Submission";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CustomerId, OrderId } from "#domain/Ids";
import { type Assortment, Invoicing, SoldCart } from "#domain/Selling";
import type { CartQuote } from "#domain/Store";
import { sumsOf } from "#localization/Sums";

import { commands, queries } from "../../Client.ts";
import { ChosenCustomer, customerQueries } from "../../CustomerField.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetAssortment } from "./Assortment.ts";
import { hasDomains, OrderInput, saleOf, usual, type Written } from "./OrderInput.ts";
import { blankDomain, GetChoosable, ProductFields, ReductionFields, SoldDomainFields } from "./SoldFields.ts";

class QuoteOrder extends UiHttpApi.QueryService<QuoteOrder>()("staff/QuoteOrder", {
  ...queries,
  group: "selling",
  endpoint: "quote",
}) {}
class Sell extends UiHttpApi.CommandService<Sell>()("staff/Sell", {
  ...commands,
  group: "selling",
  endpoint: "sell",
}) {}

const OrderForm = Form.about("NewOrderForm", CustomerId, {
  input: OrderInput,
  command: Sell,
  args: (input, id) => ({ params: { id }, payload: saleOf(input) }),
});

const decode = Schema.decodeOption(OrderInput);

/** What the order comes to as it is written at the moment, or why it is not possible like that. */
const OrderTotal = Html.component({
  name: "OrderTotal",
  props: Schema.Struct({ id: CustomerId, cart: SoldCart }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    quote: {
      query: QuoteOrder,
      args: ({ props: { cart, id } }) => ({ params: { id }, payload: cart }),
      debounce: "300 millis",
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { common, document } = words.messages;
      const shown = (quote: CartQuote) => {
        const rows = Array.flatMap([...quote.products, ...quote.domains], ({ lines }, item) =>
          Array.map(lines, (line, index) => ({ ...line, key: `${item}.${index}` })),
        );
        return Table(h, words, {
          rows,
          key: ({ key }) => key,
          columns: [
            { name: document.description, cell: ({ description }) => h.span.class("written").children(description) },
            {
              name: document.amount,
              isNumber: true,
              cell: ({ amount }) => words.format.money({ amount, currency: quote.currency }),
            },
          ],
          sums: sumsOf(quote, words),
        });
      };
      return h.div.attr("role", "status").children(
        AsyncResult.match(h.queries.quote, {
          onInitial: () => h.p.class("loading").children(common.loading),
          onFailure: (failure) =>
            Wrong(
              h,
              Option.match(AsyncResult.error(failure), {
                onNone: () => common.failure.broken,
                onSome: (error) => explain(error, words),
              }),
            ),
          onSuccess: ({ value }) => shown(value),
        }),
      );
    },
  })
  .pipe(Component.provide(QuoteOrder.layer));

const Message = UiSchema.TaggedEnum({ Ordered: { id: OrderId } });

const { Order: address } = Router.navigable(StaffRoute);

export const NewOrder = Html.component({
  name: "NewOrder",
  props: Schema.Struct({ route: StaffRoute.subset(["NewOrder"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { assortment: { query: GetAssortment, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: { Ordered: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { sales, titles } = texts;
      const own = sales.sell;
      const { params } = h.props.route;
      const { id } = params;

      const ordering = ({ contact, currency, extensions, products }: Assortment) => {
        const scene = { id, words, texts, currency, extensions };
        const first = Array.head(products);
        const initial: Written = {
          products: Option.match(first, { onNone: () => [], onSome: (product) => [usual(product)] }),
          domains: [],
          reduction: null,
          registrant: null,
          gateway: null,
          notes: "",
          isAccepted: true,
          isConfirmed: true,
          invoicing: "sent",
        };
        return OrderForm(h, {
          props: { subject: id, initial },
          onEmit: { Sent: ({ result }) => Message.Ordered({ id: result.id }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { value: whole } = form.whole;
            const registrant = fields.cell("registrant");
            const domains: Form.Cell<Written["domains"], Written> = {
              ...fields.cell("domains"),
              // Domains are registered for somebody, who is most likely the customer.
              set: (next) => ({
                ...whole,
                domains: next,
                registrant: Array.isReadonlyArrayEmpty(next)
                  ? null
                  : (whole.registrant ?? registrantOf(contact, visit.reading.region)),
              }),
            };
            return fields.form(
              ...Option.match(first, {
                onNone: () => [],
                onSome: (product) => [
                  fields.entries(fields.cell("products"), {
                    label: titles.Products,
                    add: own.addProduct,
                    blank: usual(product),
                    entry: (item) => ProductFields(h, scene, fields, item, products),
                  }),
                ],
              }),
              fields.entries(domains, {
                label: titles.Domains,
                add: own.addDomain,
                blank: blankDomain,
                entry: (domain) => SoldDomainFields(h, scene, fields, domain),
              }),
              registrant.value !== null &&
                RegistrantFields(h, words, fields, { ...registrant, value: registrant.value }),
              ...ReductionFields(scene, fields, fields.cell("reduction")),
              WayField(fields, words, fields.cell("gateway")),
              fields.area(fields.cell("notes"), { label: sales.order.notes, hint: own.notesHint }),
              fields.checkbox(fields.cell("isAccepted"), { label: own.accepted, hint: own.acceptedHint }),
              fields.checkbox(fields.cell("isConfirmed"), { label: own.confirmed }),
              fields.select(fields.cell("invoicing"), {
                label: titles.Invoice,
                hint: whole.invoicing === "none" ? own.invoicingHint : undefined,
                options: Array.map(Invoicing.literals, (value) => ({ value, label: own.invoicings[value] })),
              }),
              h.h2(own.sum),
              Option.match(Option.filter(decode(whole), hasDomains(products)), {
                onNone: () => h.p.class("faint").children(own.incomplete),
                onSome: (input) => OrderTotal(h, { props: { id, cart: saleOf(input).cart } }),
              }),
              fields.submit(own.submit),
            );
          },
        });
      };

      return ChosenCustomer(h, {
        props: { chosen: id },
        view: ({ card }) =>
          LoadedPage(
            h,
            words,
            AsyncResult.all({ customer: card, assortment: h.queries.assortment }),
            ({ assortment, customer }) =>
              Page(h, {
                props: { title: titles.NewOrder },
                view: (page) =>
                  h.section
                    .class("stack")
                    .children(
                      page.title(h.h1),
                      Facts(h, [[titles.Customer, CustomerLink(h, words, visit, customer)]]),
                      ordering(assortment),
                    ),
              }),
          ),
      });
    },
  })
  .pipe(Component.provide([customerQueries, GetAssortment.layer, GetChoosable.layer, Sell.layer]));
