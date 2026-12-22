/** The invoices of the account, and how the customer pays them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { CorrectionEntry, CorrectionFilter } from "../Corrections.ts";
import { CreditFilter, CreditPurchase, CreditView } from "../Credit.ts";
import { NotFound, Refused } from "../Errors.ts";
import { InvoiceId, JointPaymentId, PayableId, PayMethodId } from "../Ids.ts";
import { InvoiceEntry, InvoiceFilter, InvoiceView, JointPaymentView } from "../Invoices.ts";
import { GatewayName } from "../Modules.ts";
import { Page } from "../Page.ts";
import {
  Checkout,
  InvoiceGathering,
  Keepers,
  Keeping,
  Outcome,
  PayMethodEdit,
  PayMethodView,
  WayToPay,
} from "../Payments.ts";
import { AreaOfCustomer, CustomerAccess, NeedsOfCustomer, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const invoice = { id: InvoiceId };
const payable = { id: PayableId };
const payMethod = { id: PayMethodId };

export class BillingApi extends HttpApiGroup.make("billing")
  .add(
    HttpApiEndpoint.get("invoices", "/invoices", { query: InvoiceFilter, success: Page(InvoiceEntry), error }),
    HttpApiEndpoint.get("invoice", "/invoices/:id", { params: invoice, success: InvoiceView, error }),
    /** The credit notes and debit notes to them. */
    HttpApiEndpoint.get("corrections", "/corrections", {
      query: CorrectionFilter,
      success: Page(CorrectionEntry),
      error,
    }),
    /** Has several unpaid invoices be paid at once. Answers with what is to be paid for them. */
    HttpApiEndpoint.post("gatherInvoices", "/joint-payments", {
      payload: InvoiceGathering,
      success: JointPaymentId,
      error,
    }).annotate(NeedsOfCustomer, "billing"),
    HttpApiEndpoint.get("jointPayment", "/joint-payments/:id", {
      params: { id: JointPaymentId },
      success: JointPaymentView,
      error,
    }),
    /** Begins a payment with a processor, of an invoice or of several at once. */
    HttpApiEndpoint.post("checkOut", "/payables/:id/checkouts", {
      params: payable,
      payload: Schema.Struct({ gateway: GatewayName }),
      success: Checkout,
      error,
    }).annotate(NeedsOfCustomer, "billing"),
    /** Whether what the customer pays by scanning a code is paid, which the provider is asked about now and then. */
    HttpApiEndpoint.get("scanned", "/payables/:id/scans/:gateway", {
      params: { ...payable, gateway: GatewayName },
      success: Schema.Struct({ isPaid: Schema.Boolean }),
      error,
    }),
    HttpApiEndpoint.post("pay", "/payables/:id/payments", {
      params: payable,
      payload: Schema.Struct({ payMethodId: PayMethodId }),
      success: Outcome,
      error,
    }).annotate(NeedsOfCustomer, "billing"),
    HttpApiEndpoint.post("payFromCredit", "/payables/:id/credit", { params: payable, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
    HttpApiEndpoint.get("credit", "/credit", { query: CreditFilter, success: CreditView, error }),
    /** Answers with the invoice that is to be paid for it. */
    HttpApiEndpoint.post("buyCredit", "/credit", { payload: CreditPurchase, success: InvoiceId, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
    HttpApiEndpoint.get("payMethods", "/payment-methods", { success: Schema.Array(PayMethodView), error }),
    HttpApiEndpoint.post("preferPayMethod", "/payment-methods/:id/default", { params: payMethod, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
    HttpApiEndpoint.patch("editPayMethod", "/payment-methods/:id", {
      params: payMethod,
      payload: PayMethodEdit,
      error,
    }).annotate(NeedsOfCustomer, "billing"),
    HttpApiEndpoint.delete("removePayMethod", "/payment-methods/:id", { params: payMethod, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
    HttpApiEndpoint.get("payMethodKeepers", "/payment-method-keepers", { success: Keepers, error }),
    /** Begins to keep a payment method without paying: where the customer gives it. */
    HttpApiEndpoint.post("keepPayMethod", "/payment-methods", {
      payload: Schema.Struct({ gateway: GatewayName }),
      success: Keeping,
      error,
    }).annotate(NeedsOfCustomer, "billing"),
  )
  .annotate(AreaOfCustomer, "billing")
  .middleware(CustomerAccess) {}

/** With what an order can be paid, also for someone who has no account yet. */
export class GatewaysApi extends HttpApiGroup.make("gateways")
  .add(HttpApiEndpoint.get("list", "/gateways", { success: Schema.Array(WayToPay), error }))
  .middleware(VisitorAccess) {}
