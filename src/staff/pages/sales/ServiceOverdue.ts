/** What a service is late with: the unpaid invoices of its customer, and whether staff spare it for a while. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Day } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CustomerId, ServiceId } from "#domain/Ids";
import { Leniency, StaffServiceView } from "#domain/Services";

import { commands } from "../../Client.ts";
import { InvoiceNumber } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { contentsText, ListDebtors } from "../billing/Debtors.ts";
import { InvoiceState } from "../billing/InvoiceState.ts";

class SpareService extends UiHttpApi.CommandService<SpareService>()("staff/SpareService", {
  ...commands,
  group: "staffServices",
  endpoint: "spare",
}) {}

const LeniencyForm = Form.about("LeniencyForm", ServiceId, {
  input: Leniency,
  command: SpareService,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(Leniency);

/** All that the customer is late with, as a payment is often for more than one thing. */
export const UnpaidInvoices = Html.component({
  name: "UnpaidInvoices",
  props: Schema.Struct({ customerId: CustomerId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    debtors: { query: ListDebtors, args: ({ props: { customerId } }) => ({ query: { customerId } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const own = texts.billing.invoices;
      return Loaded(h, words, h.queries.debtors, ({ entries: [debtor] }) => {
        // An invoice that staff leave alone is not overdue, though the service waits for it.
        if (debtor === undefined) return h.span.attr("hidden", "");
        const { count, customer, invoices, owed } = debtor;
        return Part(
          h,
          {
            title: texts.sales.service.unpaid,
            more:
              count > invoices.length &&
              h.a
                .attr(
                  "href",
                  StaffRoute.Invoices.href({
                    search: { customerId: customer.id, status: "overdue", group: "customer" },
                  }),
                )
                .children(common.all),
          },
          Table(h, words, {
            rows: invoices,
            key: ({ id }) => id,
            empty: { add: null },
            columns: [
              { name: texts.titles.Invoice, cell: (invoice) => InvoiceNumber(h, words, visit, invoice) },
              { name: own.contents, cell: ({ contents }) => contentsText(words, contents) },
              { name: document.dueOn, isShort: true, cell: ({ dueOn }) => Day(h, words, dueOn) },
              {
                name: texts.sales.state,
                isShort: true,
                cell: (invoice) => InvoiceState(h, words, texts, invoice),
              },
              { name: document.balance, isNumber: true, cell: ({ balance }) => format.money(balance) },
            ],
            sums: [{ label: document.total, value: format.money(owed), isTotal: true }],
          }),
        );
      });
    },
  })
  .pipe(Component.provide(ListDebtors.layer));

/** Whether it is suspended by itself, and until when it is not. What is changed here is saved here. */
export const ServiceLeniency = Html.component({
  name: "ServiceLeniency",
  props: Schema.Struct({ service: StaffServiceView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.sales.service;
      const { id, overdueExempt, remindsWhileSpared, spareUntil } = h.props.service;
      const initial = filled({ overdueExempt, remindsWhileSpared, spareUntil });
      return Part(
        h,
        { title: texts.billing.overdue },
        LeniencyForm(h, {
          key: Array.join([`${overdueExempt}`, `${remindsWhileSpared}`, `${spareUntil}`], " "),
          props: { subject: id, initial },
          view: (form) => {
            const fields = Fields.of(h, words, form, "rows");
            const exempt = fields.cell("overdueExempt");
            return fields.sections(
              fields.checkbox(
                { ...exempt, value: !exempt.value, set: (suspends) => exempt.set(!suspends) },
                { label: own.suspendsByItself },
              ),
              !exempt.value && fields.optionalDay(fields.cell("spareUntil"), { label: own.spareUntil }),
              !exempt.value && fields.checkbox(fields.cell("remindsWhileSpared"), { label: own.remindsMeanwhile }),
              form.unsaved > 0 && fields.save(),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide(SpareService.layer));
