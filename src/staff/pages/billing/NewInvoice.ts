/** Writes an invoice for a customer, who is asked for first if the way here did not say it. It is a draft, and its page is where it is issued. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { CustomerId, InvoiceId } from "#domain/Ids";
import { InvoiceEdit, usualDays } from "#domain/Invoices";

import { commands } from "../../Client.ts";
import { AskCustomer, ChosenCustomer, customerQueries } from "../../CustomerField.ts";
import { CustomerLink } from "../../Links.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { blankLine, InvoiceFields } from "./InvoiceFields.ts";

class AddInvoice extends UiHttpApi.CommandService<AddInvoice>()("staff/AddInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "addInvoice",
}) {}

const InvoiceForm = Form.about("NewInvoiceForm", CustomerId, {
  input: InvoiceEdit,
  command: AddInvoice,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Added: { id: InvoiceId } });

const { Invoice: address } = Router.navigable(StaffRoute);

export const NewInvoice = Html.component({
  name: "NewInvoice",
  props: Schema.Struct({ route: StaffRoute.subset(["NewInvoice"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { billing, titles } = texts;
      const own = billing.newInvoice;
      const { customer: id } = h.props.route.search;
      if (id === undefined) {
        return Page(h, {
          props: { title: titles.NewInvoice },
          view: (page) => h.section.class("stack").children(page.title(h.h1), AskCustomer(h, { props: {} })),
        });
      }
      const due = CalendarDate.addDays(words.today, usualDays);

      return ChosenCustomer(h, {
        props: { chosen: id },
        view: ({ card }) =>
          LoadedPage(h, words, card, (customer) =>
            Page(h, {
              props: { title: titles.NewInvoice },
              view: (page) =>
                h.section.class("stack").children(
                  page.title(h.h1),
                  Facts(h, [[titles.Customer, CustomerLink(h, words, visit, customer)]]),
                  h.p(own.hint),
                  InvoiceForm(h, {
                    props: {
                      subject: id,
                      initial: {
                        due,
                        notes: "",
                        lines: [blankLine(visit.taxWrittenLines)],
                      },
                    },
                    onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        InvoiceFields(
                          h,
                          { texts, visit, words },
                          form,
                          {
                            due: fields.cell("due"),
                            lines: fields.cell("lines"),
                            notes: fields.cell("notes"),
                          },
                          { currency: customer.currency, language: customer.language },
                        ),
                        fields.submit(own.save),
                      );
                    },
                  }),
                ),
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([customerQueries, ListProductOffers.layer, AddInvoice.layer]));
