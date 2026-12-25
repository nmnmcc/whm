/** An invoice as its own page and the page of its order ask for it. */
import { Array } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";

import type { OwnInvoiceView } from "#domain/Invoices";

import { queries } from "../../Client.ts";

export class GetInvoice extends UiHttpApi.QueryService<GetInvoice>()("customer/GetInvoice", {
  ...queries,
  group: "billing",
  endpoint: "invoice",
}) {}

/** The same invoice while a payment for it is on its way. */
export class AwaitPayment extends UiHttpApi.QueryService<AwaitPayment>()("customer/AwaitPayment", {
  ...queries,
  group: "billing",
  endpoint: "invoice",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && (result.value.status !== "unpaid" || result.value.hold !== null)
      ? undefined
      : "5 seconds",
}) {}

/** Whether anything can pay it at all. */
export const canBePaid = ({ ways }: OwnInvoiceView): boolean =>
  ways !== null &&
  (ways.credit > 0 ||
    Array.isReadonlyArrayNonEmpty(ways.gateways) ||
    Array.some(ways.payMethods, ({ isUsable }) => isUsable));
