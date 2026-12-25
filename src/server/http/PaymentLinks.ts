/** What somebody does who pays invoices of a customer with a link, and their way back from the provider. */
import { Effect, Predicate, Schema } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";
import { GatewayName } from "#domain/Modules";
import { secretParam } from "#domain/SecretAddress";

import { changing } from "../database/Changes.ts";
import { sharedInvoicePdf, sharedInvoiceXml, sharedPdf } from "../documents/Documents.ts";
import { inquiry, operation } from "../Operation.ts";
import * as PaymentLinks from "../PaymentLinks.ts";
import { sharedPaymentPage } from "../Site.ts";
import { send } from "./Documents.ts";
import { summarized } from "./Elsewhere.ts";
import { answer, parametersOfReturn, unpaidAfter, visitor } from "./Gateways.ts";

export const PaymentLinksLive = HttpApiBuilder.group(Api, "paymentLinks", (handlers) =>
  handlers.handleAll({
    view: ({ params }) => inquiry(PaymentLinks.view(params.token)),
    checkOut: ({ params, payload }) =>
      Effect.flatMap(visitor, (who) => summarized(PaymentLinks.checkout(params.token, payload, who))),
    scanned: ({ params }) => summarized(changing(PaymentLinks.scanned(params.token, params.gateway))),
    transfer: ({ params }) => summarized(inquiry(PaymentLinks.transfer(params.token, params.gateway))),
    announceTransfer: ({ params }) =>
      summarized(operation(PaymentLinks.announceTransfer(params.token, params.gateway))),
    documents: ({ params }) => Effect.flatMap(inquiry(sharedPdf(params.token)), send),
    document: ({ params }) => Effect.flatMap(inquiry(sharedInvoicePdf(params.token, params.id)), send),
    documentXml: ({ params }) =>
      Effect.flatMap(inquiry(sharedInvoiceXml(params.token, params.id, params.syntax)), send),
  }),
);

/** Sends whoever comes back from a provider to the page of the link, which says if it is not paid yet. */
const returned = Effect.gen(function* () {
  const { gateway, token } = yield* HttpRouter.schemaPathParams(
    Schema.Struct({ token: Schema.RedactedFromValue(Schema.String), gateway: GatewayName }),
  );
  const unpaid = yield* PaymentLinks.returned(token, gateway, yield* parametersOfReturn).pipe(
    Effect.catchTags(unpaidAfter),
  );
  const page = yield* sharedPaymentPage(token);
  if (Predicate.isNotNull(unpaid)) page.searchParams.set("payment", unpaid);
  return HttpServerResponse.redirect(page, { status: 303 });
}).pipe(Effect.catchTag(["SchemaError", "NotFound"], () => answer(404)));

const back = "/api/payment-links/:token/return/:gateway";
const discreet = { redactedParams: [secretParam] };
export const routes = [
  HttpRouter.route("GET", back, returned, discreet),
  HttpRouter.route("POST", back, returned, discreet),
];
