/** What there is of a customer elsewhere, as their page shows the newest of it. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class ListCustomerMails extends UiHttpApi.QueryService<ListCustomerMails>()("staff/ListCustomerMails", {
  ...queries,
  group: "mailLog",
  endpoint: "ofCustomer",
}) {}
export class ListCustomerServices extends UiHttpApi.QueryService<ListCustomerServices>()("staff/ListCustomerServices", {
  ...queries,
  group: "staffServices",
  endpoint: "list",
}) {}
export class ListCustomerDomains extends UiHttpApi.QueryService<ListCustomerDomains>()("staff/ListCustomerDomains", {
  ...queries,
  group: "staffDomains",
  endpoint: "list",
}) {}
export class ListCustomerInvoices extends UiHttpApi.QueryService<ListCustomerInvoices>()("staff/ListCustomerInvoices", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoices",
}) {}
export class ListCustomerBillables extends UiHttpApi.QueryService<ListCustomerBillables>()(
  "staff/ListCustomerBillables",
  { ...queries, group: "staffBilling", endpoint: "billables" },
) {}
export class ListCustomerOrders extends UiHttpApi.QueryService<ListCustomerOrders>()("staff/ListCustomerOrders", {
  ...queries,
  group: "staffOrders",
  endpoint: "list",
}) {}
export class ListCustomerQuotes extends UiHttpApi.QueryService<ListCustomerQuotes>()("staff/ListCustomerQuotes", {
  ...queries,
  group: "staffQuotes",
  endpoint: "list",
}) {}
export class ListCustomerTickets extends UiHttpApi.QueryService<ListCustomerTickets>()("staff/ListCustomerTickets", {
  ...queries,
  group: "staffTickets",
  endpoint: "list",
}) {}
export class ListCustomerActivities extends UiHttpApi.QueryService<ListCustomerActivities>()(
  "staff/ListCustomerActivities",
  { ...queries, group: "logs", endpoint: "activities" },
) {}
