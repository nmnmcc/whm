/** What somebody does who pays invoices of a customer with a link. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { BankTransfer } from "../BankTransfers.ts";
import { Syntax } from "../Electronic.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { InvoiceId } from "../Ids.ts";
import { GatewayName } from "../Modules.ts";
import { SharedCheckout, SharedPayment } from "../PaymentLinks.ts";
import { Checkout } from "../Payments.ts";
import { VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { token: Schema.Redacted(Schema.String.check(Schema.isMaxLength(200))) };
const byWay = { ...params, gateway: GatewayName };
const ofInvoice = { ...params, id: InvoiceId };
const pdf = HttpApiSchema.StreamUint8Array({ contentType: "application/pdf" });
const xml = HttpApiSchema.StreamUint8Array({ contentType: "application/xml" });

/** Invoices of a customer that somebody pays who has no account. Whoever has the link gets to them, and to nothing else. */
export class PaymentLinksApi extends HttpApiGroup.make("paymentLinks")
  .add(
    /** What is to be paid with a link, for whom and how. A link that is no longer good, or never was, is over. */
    HttpApiEndpoint.get("view", "/payment-links/:token", { params, success: SharedPayment, error }),
    /**
     * Begins to pay what is left, as `POST /payables/:id/checkouts` does it for customers. Nothing is kept of what is
     * paid with, neither here nor at the payment provider.
     */
    HttpApiEndpoint.post("checkOut", "/payment-links/:token/checkouts", {
      params,
      payload: SharedCheckout,
      success: Checkout,
      error: limited,
    }),
    /** Whether what is paid by scanning a code is paid. A page asks it again and again while it shows the code. */
    HttpApiEndpoint.get("scanned", "/payment-links/:token/scans/:gateway", {
      params: byWay,
      success: Schema.Struct({ isPaid: Schema.Boolean }),
      error,
    }),
    /** Where the money is sent by whoever pays by transfer, how much, and what to write on it. */
    HttpApiEndpoint.get("transfer", "/payment-links/:token/transfers/:gateway", {
      params: byWay,
      success: BankTransfer,
      error,
    }),
    /** Announces that the money is on its way. For some days nobody can pay the invoices another time. */
    HttpApiEndpoint.post("announceTransfer", "/payment-links/:token/transfers/:gateway", {
      params: byWay,
      error: limited,
    }),
    /** All invoices that are to be paid with a link, in one PDF. */
    HttpApiEndpoint.get("documents", "/payment-links/:token/document", { params, success: pdf, error }),
    /** One of the invoices as PDF. */
    HttpApiEndpoint.get("document", "/payment-links/:token/invoices/:id/document", {
      params: ofInvoice,
      success: pdf,
      error,
    }),
    /** One of the invoices as XML that accounting programs read, if its customer receives e-invoices. */
    HttpApiEndpoint.get("documentXml", "/payment-links/:token/invoices/:id/einvoice/:syntax", {
      params: { ...ofInvoice, syntax: Syntax },
      success: xml,
      error,
    }),
  )
  .middleware(VisitorAccess) {}
