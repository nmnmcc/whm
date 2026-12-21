/** What payment processors call: the way back for whoever has paid or given a payment method there, and their notifications. */
import { ByteSize, Duration, Effect, Layer, Option, Predicate, Record, Schema } from "effect";
import { HttpIncomingMessage, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { keepingCookie } from "#domain/api/Access";
import { CustomerId, PayableId } from "#domain/Ids";
import { GatewayName, notificationsPath } from "#domain/Modules";
import { type KeptOutcome, Side, type Unpaid } from "#domain/Payments";

import { isRefusal } from "../modules/ModuleError.ts";
import { inquiry } from "../Operation.ts";
import { pageOf } from "../Payables.ts";
import * as Payments from "../Payments.ts";
import { payMethodsPage } from "../Site.ts";

const answer = (status: number) => Effect.succeed(HttpServerResponse.empty({ status }));

/**
 * Sends whoever comes back to the page of what they pay, which says if it is
 * not paid yet. They need not be signed in, since their session may have
 * ended meanwhile: the processor tells what the payment is for.
 */
const returned = Effect.gen(function* () {
  const { gateway, id } = yield* HttpRouter.schemaPathParams(Schema.Struct({ id: PayableId, gateway: GatewayName }));
  const parameters = Record.filter(yield* HttpServerRequest.ParsedSearchParams, Predicate.isString);
  const unpaid = yield* Payments.returned(id, gateway, parameters).pipe(
    Effect.catchTags({
      ModuleError: (error) => Effect.succeed<Unpaid>(isRefusal(error) ? "failed" : "pending"),
      // Something was paid that cannot be booked. The log says so to the staff.
      Refused: () => Effect.succeed<Unpaid>("pending"),
    }),
  );
  const page = yield* inquiry(pageOf(id));
  if (Predicate.isNotNull(unpaid)) page.searchParams.set("payment", unpaid);
  return HttpServerResponse.redirect(page, { status: 303 });
}).pipe(Effect.catchTag(["SchemaError", "NotFound"], () => answer(404)));

/**
 * Has the browser keep what the provider holds until it comes back from
 * there, or forget it. As it comes back from another site, the note goes along
 * with that visit, but not with what other sites send.
 */
export const holdNote = (note: string | null) =>
  HttpApiBuilder.securitySetCookie(keepingCookie, note ?? "", {
    path: "/",
    sameSite: "lax",
    maxAge: note === null ? 0 : Duration.hours(1),
  });

/** The same for whoever has given a payment method to be kept, for themselves or as staff for a customer. */
const kept = Effect.gen(function* () {
  const { gateway, id, side } = yield* HttpRouter.schemaPathParams(
    Schema.Struct({ side: Side, id: CustomerId, gateway: GatewayName }),
  );
  const parameters = Record.filter(yield* HttpServerRequest.ParsedSearchParams, Predicate.isString);
  const { cookies } = yield* HttpServerRequest.HttpServerRequest;
  const note = cookies[keepingCookie.key] ?? null;
  yield* holdNote(null);
  const outcome = yield* Payments.finishKeeping(id, gateway, parameters, note).pipe(
    Effect.catchTags({
      ModuleError: (error) => Effect.succeed<KeptOutcome>(isRefusal(error) ? "failed" : "pending"),
      Refused: () => Effect.succeed<KeptOutcome>("failed"),
    }),
  );
  const page = yield* payMethodsPage(side, id);
  page.searchParams.set("kept", outcome);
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
  HttpRouter.add("GET", "/api/payables/:id/return/:gateway", returned),
  HttpRouter.add("GET", "/api/payment-methods/:side/:id/return/:gateway", kept),
  HttpRouter.add("POST", notificationsPath(":gateway"), notified),
);
