/** An order that staff place for a customer, such as on the phone, with what it comes to while they write it. */
import { Array, Option, pipe, Schema } from "effect";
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
import type { CustomerCard } from "#domain/Accounts";
import { CustomerId, OrderId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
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
import { OrderInput, saleOf, soFar, type Written } from "./OrderInput.ts";
import {
  AddProduct,
  blankDomain,
  GetChoosable,
  ProductFields,
  productName,
  ReductionFields,
  SoldDomainFields,
} from "./SoldFields.ts";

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

/** What the order comes to as far as it is filled in, or why it is not possible like that, and what is still missing. */
const OrderTotal = Html.component({
  name: "OrderTotal",
  props: Schema.Struct({
    id: CustomerId,
    /** What is filled in, if anything is. */
    cart: Schema.NullOr(SoldCart),
    open: Schema.Array(Schema.Struct({ name: Schema.String, lacks: Schema.String })),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    quote: {
      query: QuoteOrder,
      args: ({ props: { cart, id }, reads: { words } }) =>
        cart === null ? undefined : { params: { id }, query: { language: words.language }, payload: cart },
      debounce: "300 millis",
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, document } = words.messages;
      const { cart, open } = h.props;
      const missing = Array.map(open, ({ lacks, name }, index) => ({
        key: `open.${index}`,
        description: name,
        lacks,
        amount: "",
      }));
      const shown = (quote: CartQuote | null) => {
        const known =
          quote === null
            ? []
            : Array.flatMap([...quote.products, ...quote.domains], ({ lines }, item) =>
                Array.map(lines, ({ amount, description }, index) => ({
                  key: `${item}.${index}`,
                  description,
                  lacks: null,
                  amount: words.format.money({ amount, currency: quote.currency }),
                })),
              );
        return Table(h, words, {
          rows: [...known, ...missing],
          key: ({ key }) => key,
          columns: [
            {
              name: document.description,
              cell: ({ description, lacks }) =>
                h.div.children(
                  h.span.class("written").children(description),
                  lacks !== null && h.p.class("faint").children(lacks),
                ),
            },
            { name: document.amount, isNumber: true, cell: ({ amount }) => amount },
          ],
          sums: quote === null ? [] : sumsOf(quote, words),
        });
      };
      if (cart === null)
        return Array.isReadonlyArrayEmpty(open)
          ? h.p.class("faint").children(texts.sales.sell.incomplete)
          : shown(null);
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

      const ordering = ({ contact, currency, extensions, products }: Assortment, customer: CustomerCard) => {
        const scene = { id, words, texts, currency, extensions };
        const initial: Written = {
          products: [],
          domains: [],
          reduction: null,
          registrant: null,
          gateway: null,
          notes: "",
          isAccepted: true,
          isConfirmed: true,
          invoicing: "sent",
        };
        /** What cannot be asked for yet, by its name, and what it lacks. */
        const openIn = ({ isReductionOpen, openItems, openNames }: ReturnType<typeof soFar>) => [
          ...Array.map(openItems, ({ item, lacks }) => ({
            name: pipe(
              Array.findFirst(products, (each) => each.id === item.productId),
              Option.match({ onNone: () => titles.Product, onSome: (product) => productName(words, texts, product) }),
            ),
            lacks: own.missing[lacks],
          })),
          ...Array.map(openNames, (name) => ({ name: name === "" ? titles.Domain : name, lacks: own.missing.rest })),
          ...(isReductionOpen ? [{ name: texts.catalog.promotions.discount, lacks: own.missing.rest }] : []),
        ];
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
            const chosen = fields.cell("products");
            const written = soFar(whole, products);
            const parts = [
              Array.isReadonlyArrayNonEmpty(products) &&
                fields.added(
                  chosen,
                  { label: titles.Products, entry: (item) => ProductFields(h, scene, fields, item, products) },
                  AddProduct(scene, fields, chosen, products),
                ),
              fields.entries(domains, {
                label: titles.Domains,
                add: own.addDomain,
                blank: blankDomain,
                entry: (domain) => SoldDomainFields(h, scene, fields, domain),
              }),
              registrant.value !== null &&
                fields.group(
                  "registrant",
                  { label: sales.domain.registrant },
                  RegistrantFields(h, words, fields, { ...registrant, value: registrant.value }),
                ),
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
            ] as const;
            return fields.form(
              h.div
                .class("beside beside-early")
                .children(
                  h.div.class("form").children(...parts),
                  h.aside
                    .class("stack stays")
                    .children(
                      h.h2(own.sum),
                      OrderTotal(h, { props: { id, cart: written.cart, open: openIn(written) } }),
                      whole.invoicing !== "none" &&
                        customer.language !== words.language &&
                        h.p.class("faint").children(own.written(endonyms[customer.language])),
                      fields.submit(own.submit),
                    ),
                ),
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
                      ordering(assortment, customer),
                    ),
              }),
          ),
      });
    },
  })
  .pipe(Component.provide([customerQueries, GetAssortment.layer, GetChoosable.layer, Sell.layer]));
