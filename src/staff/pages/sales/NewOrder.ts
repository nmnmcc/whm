/** An order that staff place for a customer, such as on the phone, with what it comes to while they write it. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { WayField } from "#components/PayMethods";
import { registrantOf } from "#components/Registrant";
import { RegistrantFields } from "#components/Registrant";
import { Facts } from "#components/Show";
import type { Submission } from "#components/Submission";
import { Words } from "#components/Words";
import type { CustomerCard } from "#domain/Accounts";
import { CustomerId, OrderId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { type Assortment, Invoicing } from "#domain/Selling";

import { commands } from "../../Client.ts";
import { ChosenCustomer, customerQueries } from "../../CustomerField.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetAssortment } from "./Assortment.ts";
import { lacksDomain, OrderInput, saleOf, soFar, type Written } from "./OrderInput.ts";
import { OrderSum, Quoted, QuoteOrder } from "./OrderSum.ts";
import {
  AddProduct,
  blankDomain,
  GetChoosable,
  ProductFields,
  productName,
  ReductionFields,
  SoldDomainFields,
} from "./SoldFields.ts";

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
        const isUnnamed = lacksDomain(products);
        /** The names of what has no price yet, as it is not filled in. */
        const openIn = ({ isReductionOpen, openItems, openNames }: ReturnType<typeof soFar>) => [
          ...Array.map(openItems, ({ productId }) =>
            pipe(
              Array.findFirst(products, ({ id: each }) => each === productId),
              Option.match({ onNone: () => titles.Product, onSome: (product) => productName(words, texts, product) }),
            ),
          ),
          ...Array.map(openNames, (name) => (name === "" ? titles.Domain : name)),
          ...(isReductionOpen ? [texts.catalog.promotions.discount] : []),
        ];

        const summary = (written: Written, submission: Submission) => {
          const read = soFar(written);
          const { cart } = read;
          return Quoted(h, {
            props: { id, cart },
            view: (quoted) =>
              OrderSum(h, words, texts, {
                isUnnamed: (place) => Option.exists(Array.get(cart?.products ?? [], place), isUnnamed),
                note:
                  written.invoicing === "none" || customer.language === words.language
                    ? null
                    : own.written(endonyms[customer.language]),
                open: openIn(read),
                // What was filled in before has a price that nobody asks for any more.
                quoted: cart === null ? null : quoted,
                submission,
              }),
          });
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
            const chosen = fields.cell("products");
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
                h.fieldset
                  .class("stack")
                  .children(
                    h.legend(h.h2(sales.domain.registrant)),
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
            return fields.beside(h.div.class("form").children(...parts), summary(whole, form.submission));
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
  .pipe(Component.provide([customerQueries, GetAssortment.layer, GetChoosable.layer, QuoteOrder.layer, Sell.layer]));
