/** What payment processors call: the way back for whoever has paid there, and their notifications. */
import { ByteSize, Effect, Layer, Option, Predicate, Record, Schema } from "effect";
import { HttpIncomingMessage, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { InvoiceId } from "#domain/Ids";
import { GatewayName, notificationsPath } from "#domain/Modules";
import type { Unpaid } from "#domain/Payments";

import { isRefusal } from "../modules/ModuleError.ts";
import * as Payments from "../Payments.ts";
import { invoicePage } from "../Site.ts";

const answer = (status: number) => Effect.succeed(HttpServerResponse.empty({ status }));

/**
 * Sends whoever comes back to the page of their invoice, which says if it is
 * not paid yet. They need not be signed in, since their session may have
 * ended meanwhile: the processor tells for which invoice the payment is.
 */
const returned = Effect.gen(function* () {
  const { gateway, id } = yield* HttpRouter.schemaPathParams(Schema.Struct({ id: InvoiceId, gateway: GatewayName }));
  const parameters = Record.filter(yield* HttpServerRequest.ParsedSearchParams, Predicate.isString);
  const unpaid = yield* Payments.returned(id, gateway, parameters).pipe(
    Effect.map((isPaid): Unpaid | null => (isPaid ? null : "pending")),
    Effect.catchTags({
      ModuleError: (error) => Effect.succeed<Unpaid>(isRefusal(error) ? "failed" : "pending"),
      // Something was paid that cannot be booked. The log says so to the staff.
      Refused: () => Effect.succeed<Unpaid>("pending"),
    }),
  );
  const page = yield* invoicePage(id);
  if (Predicate.isNotNull(unpaid)) page.searchParams.set("payment", unpaid);
  return HttpServerResponse.redirect(page, { status: 303 });
}).pipe(Effect.catchTag(["SchemaError", "NotFound"], () => answer(404)));

const largest = ByteSize.mebibytes(1);

/**
 * Takes a notification. Processors send one again that was not answered with
 * success, so that is said of everything that is done with, and of nothing
 * that could succeed later.
 */
const notified = Effect.gen(function* () {
  const { gateway } = yield* HttpRouter.schemaPathParams(Schema.Struct({ gateway: GatewayName }));
  const { headers, remoteAddress, text } = yield* HttpServerRequest.HttpServerRequest;
  const body = yield* Effect.provideService(text, HttpIncomingMessage.MaxBodySize, largest);
  const ip = Option.getOrElse(remoteAddress, () => "");
  yield* Payments.notified(gateway, { headers, body }, ip);
  return HttpServerResponse.empty();
}).pipe(
  Effect.catchTags({
    SchemaError: () => answer(404),
    Refused: ({ rule }) => answer(rule === "too_many_attempts" ? 429 : 404),
    ModuleError: ({ reason }) => answer(reason === "Unreachable" ? 503 : 400),
    // The payment that was paid back is not known yet.
    NotFound: () => answer(503),
  }),
);

export const layer = Layer.mergeAll(
  HttpRouter.add("GET", "/api/invoices/:id/return/:gateway", returned),
  HttpRouter.add("POST", notificationsPath(":gateway"), notified),
);
