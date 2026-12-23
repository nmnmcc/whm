/** What staff do with several billable items of the list at once. */
import { Component, UiHttpApi } from "effect/ui";

import * as Several from "#components/Several";
import { BillableId } from "#domain/Ids";

import { commands } from "../../Client.ts";

class Invoice extends UiHttpApi.CommandService<Invoice>()("staff/InvoiceBillables", {
  ...commands,
  group: "staffBilling",
  endpoint: "invoiceBillables",
}) {}
class Queue extends UiHttpApi.CommandService<Queue>()("staff/QueueBillables", {
  ...commands,
  group: "staffBilling",
  endpoint: "queueBillables",
}) {}

export const InvoiceBillables = Several.work("InvoiceBillables", BillableId, {
  command: Invoice,
  args: (billables) => ({ payload: { billables } }),
  needs: "billing.change",
}).pipe(Component.provide(Invoice.layer));

export const QueueBillables = Several.work("QueueBillables", BillableId, {
  command: Queue,
  args: (billables) => ({ payload: { billables } }),
  needs: "billing.change",
}).pipe(Component.provide(Queue.layer));
