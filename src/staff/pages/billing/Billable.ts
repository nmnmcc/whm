/** Something that a customer is to pay for: what it costs, when it is invoiced, and the invoices that it was on. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures } from "#components/Record";
import { Day } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { BillableEdit } from "#domain/Billables";
import { BillableId, CustomerId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { BillableFields, planText } from "./BillableFields.ts";

class GetBillable extends UiHttpApi.QueryService<GetBillable>()("staff/GetBillable", {
  ...queries,
  group: "staffBilling",
  endpoint: "billable",
}) {}
class EditBillable extends UiHttpApi.CommandService<EditBillable>()("staff/EditBillable", {
  ...commands,
  group: "staffBilling",
  endpoint: "editBillable",
}) {}
class InvoiceBillable extends UiHttpApi.CommandService<InvoiceBillable>()("staff/InvoiceBillable", {
  ...commands,
  group: "staffBilling",
  endpoint: "invoiceAhead",
}) {}
class RemoveBillable extends UiHttpApi.CommandService<RemoveBillable>()("staff/RemoveBillable", {
  ...commands,
  group: "staffBilling",
  endpoint: "removeBillable",
}) {}

const EditForm = Form.about("BillableForm", BillableId, {
  input: BillableEdit,
  command: EditBillable,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(BillableEdit);

const InvoiceButton = Action.make("InvoiceBillableButton", Schema.Struct({ id: BillableId, customerId: CustomerId }), {
  command: InvoiceBillable,
  args: ({ customerId, id }) => ({
    params: { id: customerId },
    payload: { services: [], addons: [], domains: [], billables: [id] },
  }),
});
const RemoveButton = Action.make("RemoveBillableButton", BillableId, {
  command: RemoveBillable,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Finished: {}, Removed: {} });

const { Billable: address, Billables: list } = Router.navigable(StaffRoute);

export const Billable = Html.component({
  name: "Billable",
  props: Schema.Struct({ route: StaffRoute.subset(["Billable"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { billable: { query: GetBillable, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Removed: ($) => $.run(list.replace().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const { billing, catalog, titles } = texts;
      const own = billing.billables;
      const { params, search } = h.props.route;

      return LoadedPage(h, words, h.queries.billable, (billable) => {
        const { cost, customer, description, id, invoices, language, plan, taxable, worth } = billable;
        const { currency } = cost;

        const editing = () =>
          EditForm(h, {
            props: { subject: id, initial: filled({ description, plan, taxable, worth }) },
            onEmit: { Sent: () => Message.Finished() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                BillableFields(
                  h,
                  { texts, words },
                  form,
                  {
                    description: fields.cell("description"),
                    worth: fields.cell("worth"),
                    taxable: fields.cell("taxable"),
                    plan: fields.cell("plan"),
                  },
                  {
                    currency,
                    language,
                    kinds: ["Held", "NextInvoice", "On", "Every", "Over"],
                    take: (values) => ({ ...form.whole.value, ...values }),
                  },
                ),
                fields.finish(common.save, StaffRoute.Billable.href({ params })),
              );
            },
          });

        return Page(h, {
          props: { title: description },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  actions: [
                    plan !== null &&
                      InvoiceButton(h, {
                        props: { subject: { id, customerId: customer.id }, label: own.invoiceNow, look: "main" },
                      }),
                    LinkButton(h, {
                      label: common.edit,
                      href: StaffRoute.Billable.href({ params, search: { form: "edit" } }),
                    }),
                    Array.isReadonlyArrayEmpty(invoices) &&
                      RemoveButton(h, {
                        props: {
                          subject: id,
                          label: common.remove,
                          look: "bad",
                          doubt: { question: catalog.question(description), consequence: catalog.consequence },
                        },
                        onEmit: { Done: () => Message.Removed() },
                      }),
                  ],
                  figures: Figures(h, [
                    [titles.Customer, CustomerLink(h, words, visit, customer)],
                    [own.cost, format.money(cost)],
                    [own.hours, worth._tag === "Hours" ? format.decimal(worth.hours) : null],
                    [own.rate, worth._tag === "Hours" ? format.money({ amount: worth.rate, currency }) : null],
                    [billing.lines.taxable, taxable ? common.yes : common.no],
                    [own.plan, planText({ texts, words }, plan)],
                  ]),
                  aside: [CustomerBeside(h, { props: { customer } })],
                },
                Array.isReadonlyArrayNonEmpty(invoices) &&
                  h.section.class("stack").children(
                    h.h2(titles.Invoices),
                    Table(h, words, {
                      rows: invoices,
                      key: (invoice) => invoice.id,
                      empty: { add: null },
                      columns: [
                        { name: titles.Invoice, cell: (invoice) => InvoiceLink(h, words, visit, invoice) },
                        { name: document.invoicedOn, cell: ({ issuedOn }) => Day(h, words, issuedOn) },
                      ],
                    }),
                  ),
              ),
              Front(h, {
                props: { name: "form", title: search.form === "edit" ? own.edit : null },
                slots: { form: search.form === "edit" ? editing() : null },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetBillable.layer,
      EditBillable.layer,
      InvoiceBillable.layer,
      RemoveBillable.layer,
      ListProductOffers.layer,
    ]),
  );
